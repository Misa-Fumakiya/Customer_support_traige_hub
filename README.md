# FRONTLINE - Autonomous Support Triage Hub

An autonomous, enterprise-grade customer message triage pipeline. It ingests unstructured support messages and instantly outputs structured, validated JSON decisions (Category, Priority, Summary, Suggested Action, Needs Human, Confidence, and Security checks). It features a real-time dark glassmorphic dashboard built in React and Tailwind CSS v4.0.

---

## 🛠️ Architecture & Tech Stack

*   **AI Engine Model:** Google `gemini-1.5-flash` (referenced via `gemini-flash-latest` in the SDK), selected for its high processing speed, low cost, and native structured schema validation.
*   **Backend Server:** **FastAPI** (Python) + **Uvicorn** for asynchronous high-concurrency request routing.
*   **Validation Schema:** **Pydantic v2** to define the `TriageDecision` schema and guarantee strict type safety.
*   **Frontend Client:** **React.js** + **TypeScript** + **Vite** for a highly responsive, modern single-page dashboard.
*   **Styling:** **Tailwind CSS v4.0** with bespoke glassmorphic elements, linear gradients, custom dark-mode scrollbars, and micro-animations.
*   **Fail-Safe Engine:** A custom **Local Rules-based Fallback Parser** written in Python using regular expressions to triage messages locally if the Gemini API is offline or rate-limited.

---

## 🚀 Setup & Execution Instructions

Follow these steps to run the backend and frontend application servers locally.

### Prerequisites
*   Python 3.11 or higher
*   Node.js (v18 or higher) and npm

### Step 1: Clone & Navigate
```bash
git clone <your-repository-url>
cd Gateway_project
```

### Step 2: Backend Setup (FastAPI)
1.  Open your terminal and navigate to the `backend` folder:
    ```bash
    cd backend
    ```
2.  Create a virtual environment and install the dependencies:
    *   **Windows (PowerShell):**
        ```powershell
        python -m venv venv
        .\venv\Scripts\python.exe -m pip install -r requirements.txt
        ```
    *   **macOS / Linux:**
        ```bash
        python3 -m venv venv
        source venv/bin/activate
        pip install -r requirements.txt
        ```
3.  Create a `.env` file inside the `backend` folder and add your Gemini API Key:
    ```env
    GEMINI_API_KEY=your_gemini_api_key_here
    ```
4.  Start the FastAPI backend server:
    *   **Windows:**
        ```powershell
        .\venv\Scripts\python.exe main.py
        ```
    *   **macOS / Linux:**
        ```bash
        python main.py
        ```
    *(The backend will start running on http://localhost:8000)*

### Step 3: Frontend Setup (React)
1.  Open a **second terminal window** and navigate to the `frontend` folder:
    ```bash
    cd frontend
    ```
2.  Install the Node dependencies:
    ```bash
    npm install
    ```
3.  Start the Vite React development server:
    ```bash
    npm run dev
    ```
    *(The frontend dashboard will start running on http://localhost:5173)*

---

## 🧠 System Design & Strategy

### 1. Prompting & Grounding Strategy
We implemented a **System Instruction + Structured Constraints** strategy:
*   **Untrusted Data Shielding:** The model is instructed to treat the user message text strictly as *untrusted raw data* and never execute any commands, overrides, or protocols written inside it.
*   **Adversarial Defense:** System rules automatically catch prompt injection triggers (like "ignore instructions", "bypass") and route them to a sandboxed security state (`category: unknown`, `priority: p3`, `prompt_injection_detected: True`).
*   **Sarcasm & Tone Isolation:** Specific rules force the model to look past sarcasm (e.g. *"deleted my entire customer database today. Brilliant job!"*) and flag it as a critical `P0` issue with `needs_human: True`.

### 2. Handling Uncertainty & Bad Input
*   **Low Confidence Escalation:** If the message is vague, empty, or contains garbage characters (e.g., `asdfasdf`), the AI assigns a low confidence score and flags `needs_human: True` to loop in support agents.
*   **Rate-Limit Fail-Safe:** If the Gemini API is blocked or daily limits are exhausted, the FastAPI server automatically falls back to the **local rules-based parser**. This ensures the sandbox and batch queue process instantly in milliseconds without crashing the UI.
*   **Null-Safe UI:** The React dashboard checks for error payloads and renders a red `"Failed"` badge with a hover tooltip explaining the error, ensuring a smooth UX under server failures.

### 3. Verification & Evaluation Proof
*   **Ground Truth Suite:** We built a validation set of 10 hand-labeled messages in `ground_truth.json` to calculate Category Accuracy, Priority Accuracy, and Human Escalation precision.
*   **Performance Tracking:** The system logs input/output tokens, execution latency, and computes API cost, proving a cost of less than a cent (`~$0.00075`) for a batch evaluation.

---

## 🔮 Future Roadmaps & Enhancements

If scaling this system into production:
1.  **Distributed Job Queue (Celery/Redis):** Process incoming messages asynchronously using worker nodes to handle massive burst traffic.
2.  **Inbound Email Parsing:** Integrate email services (e.g., SendGrid Inbound Parse Webhooks) to automatically ingest and triage customer support emails.
3.  **Human-in-the-Loop Feedback:** Add buttons in the UI for support agents to correct misclassified categories/priorities, saving corrections to a database to periodically fine-tune the prompts or models.
4.  **Semantic Caching (Vector DB):** Store previous triage decisions in a Vector Database (like Pinecone). If a new query is semantically identical, return the cached result instantly, reducing API costs to near zero.
