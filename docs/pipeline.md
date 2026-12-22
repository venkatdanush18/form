# How FORM turns a name into a lesson

This is the path every object follows, from the name a student types to the lesson they remember. It says where each step lives in the code, and what is still missing. New features should join this path at the right step and not build a path of their own.

| Step | What it must do | Today |
| --- | --- | --- |
| 1. Understand | Fix the spelling, work out what is meant, and decide the kind: machine, living thing, everyday object, place or process | **Mostly missing.** Only human anatomy (`anatomy.select`) and the built-in layouts (`blueprints.find_blueprint`) are recognised by name. |
| 2. Research | Collect facts, parts, sizes and history, each with its source | `research.py` reads public articles and measurements. History and contents are not collected yet. |
| 3. Get the model | Use the best source there is | Real anatomy, then a built-in layout, then a plan from the local model (`jobs.run`, `jobs.build_cad`). A person can also open the maker's CAD or a GLB file. The library of realistic models is in progress. |
| 4. Check | Recognisable, joined, plausible in size, labels on the right parts | `checker.py` checks sizes and gaps, and `layout.py` solves positions. Each part says whether its size is sourced or estimated. Nothing yet decides whether the result looks like the object. |
| 5. Prepare the teaching | Choose the way to teach by kind | `src/upgrades/story.js` orders the steps, `machines.js` holds typical speeds, and `mechanisms.js` moves the parts. Places have no way of their own yet. |
| 6. Teach | Level, pace, voice, quiz, weak topics | `src/teacher/` has three levels, voice, labels, inside views and sound. The quiz does not remember mistakes yet. |
| 7. Use it | Change, compare, measure, print, share, hologram | Print and share work (`src/making/`, `src/upgrades/share.js`). Change, compare and measure are next. |
| 8. Remember | Keep the checked model and the student's progress | Finished builds are kept in `.cache/assemblies`. Progress is not kept yet. |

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
