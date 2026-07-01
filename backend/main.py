import os
import concurrent.futures
from typing import List, Dict, Any, Optional
from pydantic import BaseModel
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from triage_engine import triage_message, TriageResult
from evaluator import run_evaluation, load_dataset

app = FastAPI(title="FRONTLINE Triage Engine API")

# Enable CORS for frontend integration
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # In production, restrict to React dev server port
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

class SingleTriageRequest(BaseModel):
    text: str
    message_id: Optional[int] = None

class TriageBatchRequest(BaseModel):
    message_ids: Optional[List[int]] = None # Process specific IDs or all if empty/none

# In-memory cache for metrics and results to avoid redundant API calls
cached_evaluation_results = None
cached_batch_results = []

@app.get("/api/dataset")
def get_dataset():
    """Retrieve the full list of 40 raw messages in the dataset."""
    try:
        return load_dataset()
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to load dataset: {str(e)}")

@app.post("/api/triage")
def post_triage(request: SingleTriageRequest):
    """Triage a single customer support message in real-time (Sandbox/Stream)."""
    result = triage_message(request.text, message_id=request.message_id)
    
    # Incrementally update batch cache if it belongs to the 40-message dataset
    if request.message_id is not None:
        global cached_batch_results
        if not isinstance(cached_batch_results, list):
            cached_batch_results = []
            
        found = False
        result_dict = result.model_dump()
        for idx, item in enumerate(cached_batch_results):
            if item.get("message_id") == request.message_id:
                cached_batch_results[idx] = result_dict
                found = True
                break
        if not found:
            cached_batch_results.append(result_dict)
            cached_batch_results.sort(key=lambda x: x.get("message_id") or 0)
            
    if result.error:
         raise HTTPException(status_code=500, detail=result.error)
    return result

@app.post("/api/triage-all")
def post_triage_all(request: TriageBatchRequest):
    """Triage all 40 messages in parallel using ThreadPoolExecutor to optimize latency."""
    global cached_batch_results
    
    dataset = load_dataset()
    if not dataset:
        raise HTTPException(status_code=404, detail="Dataset not found")
        
    # Filter if message_ids are specified
    if request.message_ids:
        dataset = [m for m in dataset if m["id"] in request.message_ids]
        
    results = []
    
    # Run API requests in parallel using threads
    with concurrent.futures.ThreadPoolExecutor(max_workers=10) as executor:
        # Submit all tasks
        future_to_msg = {
            executor.submit(triage_message, msg["text"], msg["id"]): msg for msg in dataset
        }
        
        for future in concurrent.futures.as_completed(future_to_msg):
            msg = future_to_msg[future]
            try:
                triage_res = future.result()
                results.append(triage_res.model_dump())
            except Exception as exc:
                results.append({
                    "message_id": msg["id"],
                    "raw_text": msg["text"],
                    "latency_ms": 0.0,
                    "cost_usd": 0.0,
                    "input_tokens": 0,
                    "output_tokens": 0,
                    "error": str(exc)
                })
                
    # Sort back by message id
    results.sort(key=lambda x: x["message_id"] or 0)
    
    # Cache for UI persistence if full batch
    if not request.message_ids:
        cached_batch_results = results
        
    return results

@app.get("/api/batch-results")
def get_batch_results():
    """Retrieve pre-run batch results if available, otherwise return empty list."""
    return cached_batch_results

@app.post("/api/evaluate")
def run_eval():
    """Trigger the evaluation script against 10 ground truth items, updating the metrics cache."""
    global cached_evaluation_results
    try:
        report = run_evaluation()
        if "error" in report:
            raise HTTPException(status_code=500, detail=report["error"])
        cached_evaluation_results = report
        return report
    except Exception as e:
         raise HTTPException(status_code=500, detail=f"Evaluation failed: {str(e)}")

@app.get("/api/metrics")
def get_metrics():
    """Retrieve cached evaluation metrics, or run evaluations if cache is empty."""
    global cached_evaluation_results
    if cached_evaluation_results is None:
        try:
            report = run_evaluation()
            if "error" not in report:
                cached_evaluation_results = report
        except Exception:
            pass # Suppress and return None/empty if API key not configured yet
            
    return cached_evaluation_results or {
        "evaluated_count": 0,
        "category_accuracy": 0,
        "priority_accuracy": 0,
        "needs_human_accuracy": 0,
        "overall_accuracy": 0,
        "avg_latency_ms": 0,
        "total_cost_usd": 0,
        "avg_cost_usd": 0,
        "failures": [],
        "results": []
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)
