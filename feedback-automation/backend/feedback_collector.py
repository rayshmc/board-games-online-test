"""
Feedback Collector for BoardGamesOnline
Fetches unresolved feedback from Google Sheet via Apps Script,
classifies with LLM using prompt injection defenses.
"""

import os
import json
import requests
from typing import List, Dict, Any

from stripllm import StripLLM
from dotenv import load_dotenv

load_dotenv()

STRIP = StripLLM()

WEBAPP_URL = os.getenv("WEBAPP_URL")
SECRET = os.getenv("WEBAPP_SECRET")
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")

if not all([WEBAPP_URL, SECRET, OPENAI_API_KEY]):
    raise ValueError("Missing required env vars: WEBAPP_URL, WEBAPP_SECRET, OPENAI_API_KEY")

VALID_CATEGORIES = {"bug", "feature", "praise", "other", "question"}
VALID_SEVERITIES = {"low", "medium", "high", "critical"}
MAX_FEEDBACK_LEN = 2000


def fetch_feedback() -> Dict[str, Any]:
    """Fetch unresolved feedback from Apps Script Web App."""
    resp = requests.get(WEBAPP_URL + "?secret=" + SECRET, timeout=30)
    resp.raise_for_status()
    return resp.json()


def sanitize_feedback(text: str) -> str:
    """Layer 1: Strip hidden injection vectors + length limit."""
    if not isinstance(text, str):
        text = str(text)
    cleaned = STRIP.clean(text)
    return cleaned[:MAX_FEEDBACK_LEN]


def build_prompt(feedback_items: List[Dict]) -> str:
    """Layer 2: Structured prompt with clear boundaries."""
    safe_items = []
    for item in feedback_items:
        feedback_text = (
            item.get("feedback_1")
            or item.get("feedback")
            or item.get("feedback_text")
            or item.get("message")
            or item.get("comments")
            or ""
        )
        safe_items.append({
            "row": item.get("__rowNum"),
            "timestamp": str(item.get("timestamp", "")),
            "email": str(item.get("email_addr", "")),
            "feedback": sanitize_feedback(str(feedback_text)),
        })

    instructions = """<instructions>
You are a feedback classifier for BoardGamesOnline web app.
Analyze each feedback item and classify it.
Output ONLY valid JSON array with objects:
{"row": int, "category": "bug|feature|praise|other|question", "severity": "low|medium|high|critical", "summary": "one-sentence summary"}
</instructions>"""

    feedback_data = """<feedback_data>
""" + json.dumps(safe_items, ensure_ascii=False) + """
</feedback_data>"""

    output_format = """<output_format>
[{"row": 2, "category": "bug", "severity": "high", "summary": "Login fails on Safari"}]
</output_format>"""

    return instructions + "

" + feedback_data + "

" + output_format


def classify_with_llm(prompt: str) -> List[Dict]:
    """Call LLM with structured prompt."""
    from openai import OpenAI
    client = OpenAI(api_key=OPENAI_API_KEY)

    resp = client.chat.completions.create(
        model="gpt-4o-mini",
        messages=[{"role": "user", "content": prompt}],
        temperature=0,
        response_format={"type": "json_object"},
        max_tokens=2000,
    )

    content = resp.choices[0].message.content
    data = json.loads(content)

    if isinstance(data, dict) and "results" in data:
        return data["results"]
    if isinstance(data, list):
        return data
    return []


def validate_output(results: List[Dict]) -> List[Dict]:
    """Layer 4: Validate LLM output schema."""
    validated = []
    for r in results:
        if not all(k in r for k in ("row", "category", "severity", "summary")):
            print("Skipping invalid result (missing keys): " + str(r))
            continue
        cat = str(r["category"]).lower().strip()
        sev = str(r["severity"]).lower().strip()
        if cat not in VALID_CATEGORIES:
            cat = "other"
        if sev not in VALID_SEVERITIES:
            sev = "low"
        validated.append({
            "row": int(r["row"]),
            "category": cat,
            "severity": sev,
            "summary": str(r["summary"])[:200],
        })
    return validated


def main():
    print("Fetching feedback...")
    data = fetch_feedback()
    items = data.get("feedback", [])
    if not items:
        print("No unresolved feedback found.")
        return
    print("Found " + str(len(items)) + " unresolved feedback items")
    prompt = build_prompt(items)
    print("Classifying with LLM...")
    raw_results = classify_with_llm(prompt)
    results = validate_output(raw_results)
    print("
Classified " + str(len(results)) + " items:")
    print(json.dumps(results, indent=2))
    return results


if __name__ == "__main__":
    main()
