from flask import Flask, request, jsonify, render_template
import os
import uuid
from datetime import datetime

# Optional: import Groq SDK if installed
try:
    from groq import Groq
except Exception:
    Groq = None

app = Flask(__name__, static_folder="static", template_folder="templates")

# Read API key from env var (recommended). If not set, place your key here temporarily.
GROQ_API_KEY = os.environ.get("GROQ_API_KEY", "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")

groq_client = None
if Groq is not None and GROQ_API_KEY and not GROQ_API_KEY.startswith("paste_"):
    groq_client = Groq(api_key=GROQ_API_KEY)
else:
    print("Groq client not initialized. Set GROQ_API_KEY env var and install groq SDK to enable LLM responses.")

# Simple in-memory session store: { session_id: [ {"role":"user"|"assistant"|"system","content":...}, ... ] }
# Note: in-memory only — will be lost if server restarts.
sessions = {}

WELCOME_TEXT = (
    "🌱 **Welcome to AgriBot!**\n\n"
    "I can help with crop planning, pests, irrigation, soil health, and weather. "
    "Type your question or use the mic. This is a fresh session."
)

@app.route("/")
def home():
    return render_template("index.html")

@app.route("/new_chat", methods=["GET"])
def new_chat():
    """
    Create a new session on the server and return a welcome message + session_id.
    Client should clear previous UI and use this new session id for future /chat calls.
    """
    session_id = str(uuid.uuid4())
    # initialize with a system message (optional)
    sessions[session_id] = [
        {"role": "system", "content": "You are AgriBot, a helpful farming assistant."}
    ]
    # also include the welcome in the session history as the first assistant message
    sessions[session_id].append({"role": "assistant", "content": WELCOME_TEXT})

    return jsonify({
        "session_id": session_id,
        "welcome": WELCOME_TEXT,
        "timestamp": datetime.utcnow().isoformat() + "Z"
    })

@app.route("/chat", methods=["POST"])
def chat():
    """
    Accepts JSON: { "message": "...", "session_id": "..." }
    Appends the user message to session history and calls Groq.
    Returns JSON: { "reply": "..." }
    """
    payload = request.json or {}
    user_message = payload.get("message", "")
    session_id = payload.get("session_id")

    if not session_id or session_id not in sessions:
        # If session missing or unknown, return a helpful error so client can request /new_chat
        return jsonify({"error": "Invalid or missing session_id. Call /new_chat to start a new session."}), 400

    if not user_message:
        return jsonify({"reply": "Please send a message."})

    # Append user message to session history
    sessions[session_id].append({"role": "user", "content": user_message})

    # If Groq client is not configured, return placeholder reply
    if groq_client is None:
        placeholder = (
            "Groq client is not configured on the server. Set GROQ_API_KEY and install the groq SDK. "
            "This is a placeholder reply for the new session."
        )
        # Append assistant placeholder to session for continuity
        sessions[session_id].append({"role": "assistant", "content": placeholder})
        return jsonify({"reply": placeholder})

    try:
        # Build messages list for the API from the session history (you may trim if long)
        messages = sessions[session_id][-50:]  # keep only last 50 for context, adjust as needed

        # Call Groq chat completion (same usage as before)
        response = groq_client.chat.completions.create(
            model="llama-3.3-70b-versatile",
            messages=messages,
            temperature=0.7,
            max_tokens=500
        )

        bot_reply = response.choices[0].message.content
        # Append model reply to session history
        sessions[session_id].append({"role": "assistant", "content": bot_reply})

        return jsonify({"reply": bot_reply})

    except Exception as e:
        # Log and return error text
        print("Error while calling Groq:", str(e))
        err_text = f"Error from server while calling Groq: {str(e)}"
        # Append error as assistant message so the session shows the failure
        sessions[session_id].append({"role": "assistant", "content": err_text})
        return jsonify({"reply": err_text}), 500


if __name__ == "__main__":
    # debug True for development only
    app.run(host="0.0.0.0", port=5000, debug=True)
