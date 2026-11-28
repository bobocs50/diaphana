# The teacher: what every Distil entry is measured against

## 1. What it is
A large model, fixed to GLM 5.3 (zai.glm-5.3-low-thinking) for everyone this weekend (PLATFORM_CONSTRAINTS.md). It does two jobs:
1. **Makes training data:** it labels your examples and generates more like them; the small "student" learns from them.
2. **Judges:** it scores answers on the held-out test set.

## 2. Why everyone compares against it
- The student learns from the teacher, so matching it is expected. **Beating it is the story.**
- News Gate: 90.5% vs the teacher's 79.25%. Still the strongest public entry (github.com/BatuCani/pairs-signal).
- rebel-alliance: 90 vs the teacher's 97, below the teacher. It lost (github.com/shadmanArko/rebel-alliance).
- Distil's pitch is "a small model you own does as well as a big one"; beating the teacher proves it in one number.
- Their repo states the goal as "match or beat the teacher".

## 3. How a small model beats it
On one narrow task with consistent labels:
- The teacher is a generalist and makes inconsistent calls on edge cases.
- The student is trained only on your task and your labelling rules.
- News Gate trained on human-labelled public data, not only teacher labels. That is how it got above its teacher.

## 4. What it means for picking an idea (Q-008)
Pick a task where:
- **We have, or can define, correct answers** that don't come from the teacher: a public labelled dataset or written rules.
- **The output is short and checkable:** a category, a JSON field, a decision.
- **The big model is wrong in a predictable way**, because the task needs domain rules it doesn't know.

Pitch line: "Our 0.6B beats the teacher on this task, offline, in 50 ms."
