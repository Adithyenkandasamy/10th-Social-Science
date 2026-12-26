---
name: explain-simply
description: AI explanation feature grounded in chapter text. Use for backend AI work in server/.
---
# Explain simply
- POST /explain {chapterId, itemId}; the server loads the text itself, no free-form chat
- Prompt the model to use only that text, in simple English, under 80 words, and to say when the text does not cover it
- Model and key come from environment variables
- Rate limit per device, cache answers per item, show the note and model answer if the call fails
