# chatbot_api.py
import os
from openai import OpenAI
from dotenv import load_dotenv

# Load .env
load_dotenv()

client = OpenAI(api_key=os.getenv("OPENAI_API_KEY"))

def chat_with_bot(user_input, chat_history=[]):
    response = client.chat.completions.create(
        model="gpt-4o-mini",  # you can also use "gpt-3.5-turbo"
        messages=[
            {"role": "system", "content": "You are a helpful assistant for agriculture and plant disease queries."},
            *chat_history,
            {"role": "user", "content": user_input}
        ]
    )
    return response.choices[0].message.content
