# How FORM turns a name into a lesson

This is the path every object follows, from the name a student types to the lesson they remember. It says where each step lives in the code, and what is still missing. New features should join this path at the right step and not build a path of their own.

| Step | What it must do | Today |
| --- | --- | --- |
| 1. Understand | Fix the spelling, work out what is meant, and decide the kind: machine, living thing, everyday object, place or process | `kinds.py` decides the kind from the public article, without a language model, and corrects spelling. Human anatomy and the built-in layouts are recognised by name. |
| 2. Research | Collect facts, parts, sizes and history, each with its source | `research.py` reads public articles and measurements. `places.py` adds builders, dates, contents and history for places. |
| 3. Get the model | Use the best source there is | Real anatomy, then an openly licensed model by an artist (`realmodels.py`), or a layout with the parts inside (`jobs.build_cad`). Kits add the real detail: `machine_kit.py` for machine parts, `temple_kit.py` for northern Indian temples. A person can also open the maker's CAD or a GLB file. |
| 4. Check | Recognisable, joined, plausible in size, labels on the right parts | `checker.py` checks sizes and gaps, and `layout.py` solves positions. Each part says whether its size is sourced or estimated. Nothing yet decides whether the result looks like the object. |
| 5. Prepare the teaching | Choose the way to teach by kind | `src/teacher/lessons.js` holds lessons written by hand for 11 objects, `subject.js` makes the tour of a place, and `story.js` orders the steps for the rest. `mechanisms.js` moves the parts. |
| 6. Teach | Level, pace, voice, quiz, weak topics | `src/teacher/` has three levels, voice, labels, inside views, sound, a question for each step, and repeats what was missed. |
| 7. Use it | Change, compare, measure, print, share, hologram | Print and share work (`src/making/`, `src/upgrades/share.js`). Change, compare and measure are next. |
| 8. Remember | Keep the checked model and the student's progress | Finished builds are kept in `.cache/assemblies`. `progress.js` keeps the student's progress in the browser. |

## What one step hands to the next

- **1 to 2:** the corrected name, what the person typed, and the kind.
- **2 to 3:** a list of facts. Each has its text, its source and its address.
- **3 to 4:** a model whose parts are separate meshes, and an `object-manifest/v1` record. `object.assembly` says where the shapes came from.
- **4 to 5:** the same record with the result of the checks. `assembly.recognisable` is true, false, or null when nobody checked. `assembly.interior` is true only when the creator of the model says it has an inside, and null when that is not known.
- **5 to 6:** steps. Each step names the parts it is about, what they do while it is explained, and its sources.
- **6 to 8:** answers, kept only on the student's own computer.

## Rules for every step

1. **Say what is not known.** A guess is marked as an estimate. A model that is not a true likeness says so. A place whose inside is not in the model or the sources says so.
2. **Show only what the words say.** The parts that move and light up are the parts being explained.
3. **Motion and sound share one clock.** Both come from `mechanisms.js`. If the picture is slowed down, the note on screen gives the real speed.
4. **Do not make motion up.** Things with no moving parts keep still and are taught another way.
5. **If a step fails, try the next source.** If none is left, stop with a message that helps.
6. **Draw again without planning again.** When only the solids change, a saved plan is used again (`jobs.rebuild`), because planning takes minutes.
