---
name: chapter-content
description: Creates chapter JSON from the textbook PDF. Use when adding or fixing notes, word meanings or questions.
---
# Chapter content
Write public/content/<chapter-id>.json:

```json
{
  "id": "history-01", "subject": "history", "title": "",
  "notes": [{"id": "n1", "text": "", "page": 0}],
  "words": [{"word": "", "meaning": ""}],
  "events": [{"id": "e1", "date": "", "sortKey": 0, "text": "", "trick": "", "page": 0}],
  "places": [{"id": "p1", "name": "", "map": "world", "x": 0, "y": 0}],
  "questions": [{"id": "q1", "marks": 1, "type": "mcq", "q": "", "options": [], "answer": "", "keyPoints": [], "hint": "", "priority": "pass", "page": 0, "reviewed": false}],
  "matches": [{"left": "", "right": "", "page": 0}]
}
```
- type: mcq (1 mark) or written (2 and 5 marks). priority: pass or more
- Take book-back questions first
- Extract text, then check the page visually, since tables and columns can scramble
- Leave reviewed false until a human checks it
