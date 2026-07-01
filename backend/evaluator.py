import json
import os
from typing import Dict, List, Any
from triage_engine import triage_message, TriageResult

DATASET_PATH = os.path.join(os.path.dirname(__file__), "data", "dataset.json")
GROUND_TRUTH_PATH = os.path.join(os.path.dirname(__file__), "data", "ground_truth.json")

def load_dataset() -> List[Dict[str, Any]]:
    if not os.path.exists(DATASET_PATH):
        return []
    with open(DATASET_PATH, "r", encoding="utf-8") as f:
        return json.load(f)

def load_ground_truth() -> Dict[str, Dict[str, Any]]:
    if not os.path.exists(GROUND_TRUTH_PATH):
        return {}
    with open(GROUND_TRUTH_PATH, "r", encoding="utf-8") as f:
        return json.load(f)

def run_evaluation() -> Dict[str, Any]:
    dataset = load_dataset()
    ground_truth = load_ground_truth()
    
    if not dataset or not ground_truth:
        return {
            "error": "Dataset or Ground Truth files are missing."
        }
        
    results = []
    total_latency = 0.0
    total_cost = 0.0
    
    category_matches = 0
    priority_matches = 0
    needs_human_matches = 0
    perfect_matches = 0
    evaluated_count = 0
    
    failures = []
    
    for msg in dataset:
        msg_id_str = str(msg["id"])
        if msg_id_str not in ground_truth:
            continue
            
        expected = ground_truth[msg_id_str]
        evaluated_count += 1
        
        # Run triage
        triage_res: TriageResult = triage_message(msg["text"], message_id=msg["id"])
        
        if triage_res.error:
            failures.append({
                "message_id": msg["id"],
                "text": msg["text"],
                "error": triage_res.error
            })
            continue
            
        decision = triage_res.decision
        total_latency += triage_res.latency_ms
        total_cost += triage_res.cost_usd
        
        # Compare
        cat_match = decision.category.value == expected["category"]
        pri_match = decision.priority.value == expected["priority"]
        human_match = decision.needs_human == expected["needs_human"]
        
        if cat_match:
            category_matches += 1
        if pri_match:
            priority_matches += 1
        if human_match:
            needs_human_matches += 1
            
        is_perfect = cat_match and pri_match and human_match
        if is_perfect:
            perfect_matches += 1
        else:
            failures.append({
                "message_id": msg["id"],
                "text": msg["text"],
                "expected": expected,
                "actual": {
                    "category": decision.category.value,
                    "priority": decision.priority.value,
                    "needs_human": decision.needs_human
                },
                "explanation": decision.explanation
            })
            
        results.append({
            "message_id": msg["id"],
            "text": msg["text"],
            "expected": expected,
            "actual": {
                "category": decision.category.value,
                "priority": decision.priority.value,
                "needs_human": decision.needs_human,
                "confidence": decision.confidence,
                "prompt_injection_detected": decision.prompt_injection_detected,
                "summary": decision.summary,
                "suggested_action": decision.suggested_action,
                "explanation": decision.explanation
            },
            "latency_ms": triage_res.latency_ms,
            "cost_usd": triage_res.cost_usd
        })
        
    if evaluated_count == 0:
        return {"error": "No ground truth messages were evaluated."}
        
    metrics = {
        "evaluated_count": evaluated_count,
        "category_accuracy": round((category_matches / evaluated_count) * 100, 2),
        "priority_accuracy": round((priority_matches / evaluated_count) * 100, 2),
        "needs_human_accuracy": round((needs_human_matches / evaluated_count) * 100, 2),
        "overall_accuracy": round((perfect_matches / evaluated_count) * 100, 2),
        "avg_latency_ms": round(total_latency / evaluated_count, 2),
        "total_cost_usd": round(total_cost, 6),
        "avg_cost_usd": round(total_cost / evaluated_count, 6),
        "failures": failures,
        "results": results
    }
    
    return metrics

if __name__ == "__main__":
    print("Running evaluation against 10 Ground Truth messages...")
    try:
        report = run_evaluation()
        print("\nEvaluation Results:")
        print(f"Overall Perfect Agreement Accuracy: {report.get('overall_accuracy')}%")
        print(f"Category Accuracy: {report.get('category_accuracy')}%")
        print(f"Priority Accuracy: {report.get('priority_accuracy')}%")
        print(f"Needs Human Accuracy: {report.get('needs_human_accuracy')}%")
        print(f"Average Latency: {report.get('avg_latency_ms')} ms")
        print(f"Total API Cost for 10 calls: ${report.get('total_cost_usd'):.6f}")
        print(f"Failed Cases: {len(report.get('failures', []))}")
        for failure in report.get('failures', []):
             print(f"\n--- Failure for Msg #{failure.get('message_id')} ---")
             # Escape all non-ASCII characters to prevent Windows console encoding crashes
             raw_text = failure.get('text', '')
             ascii_text = raw_text.encode('ascii', errors='backslashreplace').decode('ascii')
             print(f"Text: {ascii_text}")
             if "error" in failure:
                 err_msg = str(failure.get('error', '')).encode('ascii', errors='backslashreplace').decode('ascii')
                 print(f"API Error: {err_msg}")
             else:
                 expected_val = str(failure.get('expected', '')).encode('ascii', errors='backslashreplace').decode('ascii')
                 actual_val = str(failure.get('actual', '')).encode('ascii', errors='backslashreplace').decode('ascii')
                 reason_val = str(failure.get('explanation', '')).encode('ascii', errors='backslashreplace').decode('ascii')
                 print(f"Expected: {expected_val}")
                 print(f"Actual:   {actual_val}")
                 print(f"Reasoning: {reason_val}")
    except Exception as e:
        import traceback
        traceback.print_exc()
