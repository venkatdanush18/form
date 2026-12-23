# Ready objects

`first-25.json` lists the first 25 objects, the most useful ones for students. `model` is the Objaverse id that was chosen by eye. The rest of the library follows after these are checked.

Each object gets a folder `library/<id>/`. Models, manifests and pictures are added after each test build. `lesson.json` can be written before that.

## lesson.json

```json
{
  "steps": [
    {
      "title": "Close the lid",
      "parts": ["Lid", "Lock"],
      "missing": [],
      "simple": "One or two short sentences for a young student.",
      "school": "The normal explanation.",
      "expert": "The exact explanation, with the right terms.",
      "source": { "quote": "A sentence copied from the source.", "title": "Pressure cooker", "url": "https://en.wikipedia.org/wiki/Pressure_cooker" }
    }
  ]
}
```

- Four to eight steps, in the order things happen. For a place, the steps are its history and what to look at.
- `parts` must be exact part names of the 3D model. They are in `manifest.json` once the object is built. Until then, write the everyday name of the part. It is matched to the model afterwards.
- `missing` names parts a step needs that the model does not have.
- `source` must really support the step. Use `null` when nothing does: FORM then marks the step as not checked.
- Facts are never invented, and names guessed by an AI are never taught as facts.
- Two optional fields: `question` is `[question, right answer, wrong, wrong]` as in `src/teacher/lessons.js`, and `"checked": true` marks a step a person or a source check approved. FORM keeps both and does not show "Written by the local AI" for these steps.

`shows` in `first-25.json` says what the model looks like from its preview pictures. It is confirmed after the test build.
