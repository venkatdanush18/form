# About FORM

FORM is a 3D studio for students. Type the name of an object, and FORM finds or builds a 3D model of it, takes it apart, and explains it with movement, labels, sound and a voice.

It runs on your own computer. There is no account, and the models you make and your learning record stay with you.

## Creator

FORM was made by **Venkat Danush Akula** ([@venkatdanush18](https://github.com/venkatdanush18)), who had the idea, decides how it should look and teach, and tests it. Much of the code was written with the help of Claude, an AI assistant by Anthropic.

## What it does

**Build**
- Finds an openly licensed realistic model for a name, splits it into parts, and shows who made it.
- Builds a parts diagram with the inside of a machine: motor, gearbox, bearings, shaft and so on.
- Shows human anatomy from real reference shapes.
- Opens your own GLB models and makers' STEP files.

**Learn**
- **Machines and the heart:** each step runs the model, moves the camera to its parts, and shows where energy, blood or material goes, at three levels of detail.
- **Places:** a tour with history, builders, contents and dates, in the words of the source.
- **Personal learning:** a question for each step. What you miss comes back first, and FORM suggests an easier or harder level and what to learn next.
- Labels, see-through and cut-open views, exploded views, lessons and quizzes.
- Sound made to match the object, and quieter while the voice talks.

**Use**
- Control the model with your hands through the camera, or with your voice in Chrome or Edge.
- Save files for 3D printing with colours and size, or export GLB and STEP.
- Share a model with a phone on the same Wi-Fi, and see it in your room in AR.
- View it as a hologram, or in a layout for a four-sided reflecting pyramid.

## How it works

1. **Understand.** FORM looks up the name and decides what kind of thing it is: a machine, something living, an object or a place.
2. **Research.** It reads public articles and measurements, and keeps the source of each fact.
3. **Get the model.** It uses anatomy data, a realistic model from an open library, or its own builder.
4. **Check.** It looks for parts that overlap or float, and marks sizes as sourced or estimated.
5. **Teach.** It chooses the way to explain that fits the kind of thing, and moves only the parts being explained.
6. **Remember.** It keeps what you know and what you missed in your browser.

[docs/pipeline.md](docs/pipeline.md) says where each step is in the code.

## What it is built with

| Used for | Tool or data | Licence |
| --- | --- | --- |
| 3D view | [three.js](https://threejs.org) | MIT |
| App server | [Node.js](https://nodejs.org), [FastAPI](https://fastapi.tiangolo.com) | MIT and others |
| Mac and Windows apps | [Electron](https://www.electronjs.org), [uv](https://docs.astral.sh/uv/) | MIT; MIT or Apache-2.0 |
| Building solid parts | [build123d](https://github.com/gumyr/build123d), [trimesh](https://trimesh.org) | Apache-2.0, MIT |
| Quick solid previews | [Sculta](https://github.com/wrong-nebula/sculta) | GPL-3.0-or-later |
| Realistic models | [Objaverse 1.0](https://huggingface.co/datasets/allenai/objaverse) | List ODC-By 1.0. Each model has its own: CC BY, CC BY-SA or CC0 |
| Human anatomy | [BodyParts3D](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html), © The Database Center for Life Science | CC BY 4.0 |
| Voices | [Kokoro 82M](https://huggingface.co/hexgrad/Kokoro-82M), read through [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) | Apache 2.0 and MIT |
| Story films | [Mediabunny](https://mediabunny.dev) writes the MP4 files | MPL 2.0 |
| Checking pictures of models | [CLIP](https://huggingface.co/Xenova/clip-vit-base-patch16) | MIT |
| Surfaces, studio light and the warehouse behind the object | [ambientCG](https://ambientcg.com/license), [Poly Haven](https://polyhaven.com/license) | CC0 |
| Facts and history | [Wikipedia](https://en.wikipedia.org), [Wikidata](https://www.wikidata.org) | CC BY-SA 4.0, CC0 |
| Hand control | [MediaPipe](https://github.com/google-ai-edge/mediapipe) | Apache-2.0 |
| Local AI, installed separately | [Ollama](https://ollama.com) with Llama 3 and Qwen3-VL 8B | MIT; each model has its own licence |
| Phone AR files and QR codes | [fflate](https://github.com/101arrowz/fflate), [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) | MIT |

Optional and off until you set them up: Gemini for concept pictures, Freesound for recordings, and Hunyuan3D for turning one photo into a shape. Hunyuan3D is not part of FORM, and [its licence](https://github.com/Tencent-Hunyuan/Hunyuan3D-2/blob/main/LICENSE) does not cover the European Union, the United Kingdom or South Korea.

FORM's own code is under the [GNU GPL, version 3 or later](LICENSE).

## What it cannot do yet

- **It can be wrong.** The lessons for 11 built-in objects and the heart are written by hand. Lessons for other machines are written by a local AI. FORM says when it found no source for a step.
- **The right model is not always found.** Realistic models come from many artists and may be stylised. "Shark", for example, finds a cartoon character. **Try another version** builds the next match.
- **Realistic models are often only a shell.** Use the parts diagram to see inside. Some part names are an AI's guess. FORM hides those until you ask, and then adds a question mark.
- **Most sizes in parts diagrams are estimates.** These are study models, not manufacturing data. The movement is a teaching animation, not a simulation, and the anatomy is not medical advice.
- **The interface and lessons are in English only.**
- **Not tested yet:** a real 3D printer, and AR on a real phone.

## Planned

Walking inside places, process mode for things like photosynthesis and rain, a guided story mode, better holograms with head tracking, changing and comparing models after they are built, measuring, materials and strength, and asking the teacher questions by voice.
