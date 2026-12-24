# FORM — 3D Gesture Studio

A dual-mode 3D object explorer with a simple create flow, searchable parts, hand gestures, object sound, and portable study exports.

[About FORM](ABOUT.md) says what it does, who made it, what it is built with, and what it cannot do yet.

## Install the app

FORM runs as an app on Apple silicon Macs and 64-bit Windows computers. Download the `.dmg` (Mac) or `.exe` (Windows) from this repository's **Releases** page when one is published there, or [build it yourself](#build-the-desktop-apps).

- **Mac:** open the `.dmg` and drag FORM to Applications. The app has no Apple developer signature, so macOS blocks it the first time. Open **System Settings → Privacy & Security** and press **Open Anyway**.
- **Windows:** run the `.exe`. It has no paid signature either, so SmartScreen may warn you. Choose **More info → Run anyway**.

FORM opens at once with ready objects. To build any object by name, it downloads the 3D tools once, about 1 GB. The local AI is a separate choice and needs the free app [Ollama](https://ollama.com/download). Setup offers three sizes, marks the one that suits the computer, and downloads it while you already use FORM:

| Size | Download | Suits |
| --- | --- | --- |
| Light | 1.9 GB | Computers with 8 GB of memory. Makes the most mistakes. |
| Normal | 3.3 GB | Computers with 16 GB of memory. |
| Full | 6.2 GB | Computers with 24 GB of memory or more. |

To change the size later, choose **Help → Get 3D tools or local AI**. The old AI stays in Ollama until you remove it there. Without an AI, FORM can still build models from the open library, common machines, and human anatomy.

The app does everything the browser version does, except voice commands and spoken questions: these need the speech service in Chrome or Edge. Choose **Help → Open in browser** to use them. The app and the browser version keep separate **Saved models**; use **Export GLB** to move one.

Everything FORM downloads or saves is in one folder: `~/Library/Application Support/FORM` on a Mac and `%LOCALAPPDATA%\FORM` on Windows. Removing the app leaves that folder, so delete it too if you want the space back.

## Run from the source code

You need [Node.js](https://nodejs.org) 22 or later, and [uv](https://docs.astral.sh/uv/) or Python 3.11.

```sh
npm install
npm run setup
npm run dev
```

Open `http://127.0.0.1:4173`. The Python backend starts by itself. `npm run setup` installs the Python packages, the 3D builder, the anatomy library, the textures, and the search list of realistic models (about 1 GB). It skips what is already there, so it is safe to run again.

FORM also opens without any of this: **Open a ready object** on the home screen shows a shelf of finished models that need no Python, no AI and no internet (see [library/README.md](library/README.md)). Building a new object by name needs the 3D tools. The desktop app starts this way too, and **3D tools and local AI** in its menu downloads the rest when you want it.

To plan new objects, write lessons, and answer questions, install [Ollama](https://ollama.com/download) and choose a size with `npm run setup -- --ai normal` (`light`, `normal` or `full`). One free model does all of it on your computer. Object research adds public reference links from Wikimedia’s open MediaWiki search API. These paths use no cloud API credits. Natural speech can use a Gemini key if you add one. Making pictures with Gemini costs money, so it stays off unless you set `FORM_ALLOW_PAID_IMAGES=yes`. To add keys or choose other installed models, copy `.env.example` to `.env` and edit it.

### Build the desktop apps

```sh
cd desktop
npm install
npm run build
```

The installer appears in `desktop/dist`. Build the Mac app on a Mac and the Windows app on Windows. The app includes every file that Git tracks, so new features need no extra packaging work. If a feature needs a download, add a step to `STEPS` in `tools/setup.mjs`. The icons are `brand/form.icns` and `brand/form.ico`. `npm run smoke -- <path to the built app>` sets up a fresh copy and builds two models with it.

## Blender, sounds, and Hunyuan3D

The Blender MCP connection is optional and operates only while Blender is open. Freesound MCP is launched through `tools/freesound_mcp_launcher.mjs`; it reads `FREESOUND_API_KEY` from `.env` and places requested downloads in `public/assets/sounds/freesound`. FORM’s **Find open sound** picker also searches Freesound through the backend. Keep the key in `.env`, which is ignored by Git. Review sound licenses and attribution before using downloaded audio.

### Local image-to-3D generation

FORM uses Tencent’s [Hunyuan3D-2](https://github.com/Tencent-Hunyuan/Hunyuan3D-2) shape pipeline for one-image mesh generation. On Apple Silicon it selects PyTorch MPS and the 0.6B Mini Turbo shape model; shape-only generation avoids the much larger texture pipeline. Install the local code and Python dependencies with:

```sh
bash tools/setup_hunyuan3d.sh
```

Restart FORM after setup. The model weights download on the first Hunyuan3D generation, so that first build needs internet access and can take longer. Later builds use the local cache. The model runs on the device and the reference image is sent to the local FORM backend. Tencent’s [Hunyuan3D license](https://github.com/Tencent-Hunyuan/Hunyuan3D-2/blob/main/LICENSE) does not cover the European Union, the United Kingdom, or South Korea, including use of generated models there. Products with more than 1 million monthly users need Tencent’s approval, and an acceptable use policy applies. Read it before using or redistributing the code or weights.

## Create and explore

Enter the name of any object and press **Build realistic model**. A name is enough. **Stop build** cancels at any time.

1. **Search** looks through about 723,000 openly licensed models in [Objaverse 1.0](https://huggingface.co/datasets/allenai/objaverse) for that name. Models limited to non-commercial use are left out.
2. **Choose** reads each candidate's parts and materials, then uses CLIP on this computer to check that the preview looks like the real object.
3. **Separate** downloads one model and splits it into separate parts. Its own shapes, textures, and materials are kept.
4. **Name** keeps the part names the creator gave. The local `qwen3-vl:8b` model suggests names for the rest, for at most 75 seconds. Suggestions are often wrong, so they are marked "please check".

What happens when the library lacks the name:

| Situation | Result |
| --- | --- |
| The object has another common name | FORM searches for that name. |
| Only the general kind exists, such as a motorcycle for "Hero Splendor" | FORM builds the closest kind and says so under the title. |
| Nothing suitable exists | FORM researches the object and builds a parts diagram instead. It then draws the result and uses CLIP to check that the shape looks like the object. If it does not, the title area says "Parts diagram only". |
| The name is a human organ or the human body | FORM uses the BodyParts3D anatomy meshes. |

FORM shows pictures of the matching models, so you can tap the right one. **More > Wrong object?** marks the open model as wrong, remembers that, and shows the others. Every model shows its creator and licence. Keep that credit when you share it.

**Parts diagram with internals** researches the object and builds simplified CAD parts, including inside parts that artists often leave out. It reads Wikipedia and Wikidata, chooses a layout, and builds each part as a solid at real scale with build123d. Common machines have a hand-written layout in `backend/assembly/blueprints.py`, and 102 everyday objects have one in `backend/assembly/templates.txt`. Those need no AI. Other objects are put together as described below. Pages are cached in `.cache/research` for 14 days. A checker then looks for parts that overlap, stick out, or float, and repairs them. What it corrected is listed in the model's evidence.

![A temple and an electric motor that FORM created, whole and in parts](docs/kits.jpg)

**Kits** give created objects their real detail. The local model never draws anything, so it cannot draw a wrong shape.

- The machine kit (`backend/assembly/machine_kit.py`) works on every parts plan. A bearing gets rings, balls and a cage. A motor's stator becomes a steel core and copper windings, and its rotor a core with bars and end rings. Gears, planetary gearboxes, pistons, crankshafts, camshafts, flywheels, pulleys, brake discs, compressor and turbine stages, impellers, radiators, heat sinks and battery cells are drawn in detail too. The rules go by what a part is called, not by which object it belongs to. When a plan has one shaft, everything that turns on it is put in line, because small models often cross them.
- New objects are put together from 117 drawn pieces in `backend/assembly/pieces.txt`, such as spouts, grips, seats and housings. The local model only chooses: which piece, on which side, how big, which colour. FORM's own code places and draws them. FORM then draws a small picture, scores it with CLIP, and tries other sides, sizes and colours for about 40 seconds. If the result still does not look right, the model looks at the picture and corrects up to three parts, and then starts once more from the beginning. The best try is kept. It is labelled "AI-built concept, not an exact model". Motors, pumps and other machines get a full parts plan instead, because their inside matters most.
- The temple kit (`backend/assembly/temple_kit.py` and `tools/temple_builder.py`) creates North Indian (Nagara) temples when FORM finds no open model of one. The local model fills in a short form with the halls, floors and sizes from the article. FORM checks the form, repairs it, and builds the temple with every hall, floor, roof and tower as a separate part. Other temple styles, such as the Dravidian style, do not have a kit yet, so FORM still says that it found no model.

Each part shows what is known about it:

| Label | Meaning |
| --- | --- |
| Sourced size | A sentence or Wikidata value for that dimension was found and is shown with the part. |
| Name found in a source | A source mentions the part. Its size is still an estimate. |
| Estimated | No source was found. The part and its size come from general knowledge. |

Most machine dimensions are estimates. The result is a study model, not manufacturing data, and it does not reproduce a specific product. For an exact product, open the maker's CAD as described under source-backed assemblies.

### Show FORM a real thing

Press the camera button in the search bar, hold one thing in the frame, and take a picture, or choose a photo. The local vision model suggests up to four names. Tap the right one, or type another, and FORM builds it. The picture is not saved and stays on your computer.

### Image shape

**Image shape (one mesh)** runs Hunyuan3D-2 on one reference image and creates one untextured outer mesh. If you do not upload a photo, FORM first looks for a clearly licensed Wikimedia Commons image, then tries Gemini if a key is configured. The image source and license are kept in the study manifest. **Quick local preview** makes editable illustrative parts with Sculta.

FORM can use up to six uploaded reference photos when planning parts, but Hunyuan3D reconstructs from the first image only. Use a clear, centered image with one visible object for a stronger shape. Generated concept images are not verified source photos.

Imported GLBs stay on the device and are not uploaded. One-part files load normally; **Explode** is disabled with an explanation because a single part cannot be separated.

### Source-backed assemblies

For separate researched components, open a `.glb` together with its `.json` FORM manifest using **Open source GLB + manifest**. Give every selectable part a unique GLB node name and use the same value in `parts[].mesh_name`. The manifest can carry each part’s system, parent, function, evidence, citations, dimensions, material notes, and sound key, plus object units and license/credit data. FORM saves these details with the model and includes them in exported manifests. It checks that manifest parts map to model nodes; it does not certify the supplied source or its accuracy. See [the asset sourcing and accuracy guide](docs/asset-sourcing-and-accuracy.md) for sources, the manifest format, and the recommended review steps.

GLB mesh extents are reported in source model units when a manifest does not provide dimensions. These are not real-world measurements until the source scale and units are documented. Use cited drawings or CAD for engineering dimensions, and domain tools with actual inputs for physical flow or motion.

## Learn, share, and view in your space

- **How it works** — press **How it works**, then **Play all**. FORM narrates the main steps, highlights the part that is acting, and moves it: wheels, shafts, gears, and blades turn, pistons slide, heaters glow, and hearts beat. The movement shows the idea. It is not a physics simulation, and speeds and gear ratios are illustrative.
  - **Voices** — choose **Heart**, **Michael**, or **George** in the menu. They run on your computer, with no account and no internet. Setup downloads them once (206 MB).
  - **Three levels** — **Simple**, **School**, and **Expert** change how each step is explained. **Pause**, **Repeat**, and **Slower** control the voice, and the camera moves to the parts being explained.
  - **Make video** — turns the lesson into a story film of about a minute: a hook, a journey through the parts, something surprising, and an ending. It has a voice, music, the object's own sound and large captions, and it is saved as an MP4 file. Facts come from the lesson, and the film ends with its sources. Everything is made on your computer, and you can stop at any time.
  - **Any object** — the first time you open it, the local model writes a lesson for that object from the articles FORM read, which takes a minute or two. Each step shows the closest sentence FORM found. When there is none, the step says **Not sure**, so check it before relying on it.
  - **The heart** — a lesson written by hand and checked against the linked articles. Blue beads show blood that is low in oxygen and red beads show blood that is rich in it. They stop at each valve while it is closed. It is a teaching animation, not a simulation or medical advice.
- **Labels** — point at a part to see its name. Press **Labels** or `N` to show the names of up to six main parts beside the object. Names stay hidden during a quiz.
- **Inside** — press **Inside** or `I` for a see-through or cut-open view. Slide **Depth** to move the cut and use **Turn cut** to change its direction.
- **Start learning** (inside **Learn**) — a short session that follows you. FORM explains an idea, asks about it, and picks what comes next from your answers: missed ideas come back soon, known ones wait, words get simpler after mistakes and deeper after success. A finished lesson by the local AI is read first, with its source or a warning, and is never tested. It works for any object with certain part names. Questions come only from hand-written lessons, article sentences and part names, never from the wording of the local AI. Your record stays in your browser.
- **Learn** (or **L**) — a guided tour of the main parts, then a quiz that asks you to point at the right part or pick the right answer. Missed parts are listed at the end for review.
- **More → Share and AR** — makes a link and QR code for phones and computers on the same Wi-Fi. Nothing is shared until you press the button. Only that one model is reachable, its address is unguessable, and **Stop sharing** or closing FORM ends it. **Save shareable file** makes one HTML file that opens in any modern browser without FORM.
- **AR at real size** — open the shared link on an iPhone or iPad and tap **View in your space**. Models with a known scale appear at real size, so a car is car-sized. Others are scaled to 30 cm. Android phones open Google Scene Viewer, which may refuse a link that is not on the public internet.

The share link uses port 4180 (set `SHARE_PORT` to change it). A computer firewall may ask to allow Node.js the first time.

### Open a maker's STEP file

**Open 3D model** also accepts `.step` and `.stp` files, which many makers publish for their products. FORM keeps the exact shapes, sizes, names, colours, and positions, and splits the assembly into its parts (up to 400). It needs the separate-part builder. Files stay on this computer.

## Saved models

Created and imported models are saved automatically to **Saved models** in this browser using IndexedDB. Use **Save to library** after editing to update the saved copy. The library is local to this browser and device; use **Export GLB** to move a model elsewhere. If browser storage is full or unavailable, FORM shows a save error and the GLB export remains available.

### Gesture guide

Click **Hands** to start local hand tracking. Choose **Full** for the camera behind the full-screen model or **Side** for a small camera picture-in-picture while the model stays on a dark canvas. The tracker is capped at 30 FPS and requests a 640 × 480 camera stream. A live cue highlights the gesture being recognized. Tracking stops when the page is hidden.

- Pinch and move one hand to rotate; point or open a hand over a part and pinch to inspect it.
- Pinch with both hands to move and scale the view.
- Hold two fists briefly to toggle explode or assemble. Relax both hands between toggles.
- Hold both open palms to re-frame the object.
- A quick pinch and release away from a part runs or pauses the model.
- While sound or motion is active, pinch and move the chosen speed hand vertically to adjust speed. Pinch and move sideways to keep rotating the model. Change **Speed hand** between left and right in the gesture guide.
- Thumbs up brightens one step; thumbs down dims one step. Release and repeat for another step. Brightness is saved on this device.
- Hold an open hand over a component until it highlights, pinch to grab it, flick toward a screen edge, and release to remove it. Say “undo” or “show all” to restore it.
- Select and pinch a part to open it. In that view, thumbs up cycles its color, thumbs down hides it, and a peace sign adds a bolt beside it. Practice includes brightness and part editing.
- Hold one fist briefly to clutch gesture movement. A peace sign toggles hologram view. Voice commands or the sound button control object sound.
- **Practice** opens a guided session with one detected gesture at a time, skip, and progress. It covers rotate, move and zoom, inspect, re-frame, run or pause, speed, brightness, toss part, hologram, clutch, part editing, and explode / assemble.

Click **Voice** or press **V** to start the microphone. Try “make this blue,” “hide this,” “show all,” “undo,” “add a bolt,” “add something to it,” “brighter,” or “explain this part.” Voice-added shapes use Sculta and are illustrative. Speech recognition needs browser microphone permission; research questions use the local Ollama model.

Mouse drag, scroll, and touch work in the viewport. Keyboard controls: **Space** reset, **R** re-center, **E** explode, **H** hologram, **M** mute, **X** X-ray, **G** gesture mode, **L** learn, **N** part names, **I** see inside, **V** voice mode, and **Enter** run or pause.

### Display and sound

The object stands in a bright room with its name behind it and the tools in a ring on the floor around it. **Real**, **Hologram** and **Both** at the top change how it is drawn: Real uses sunlight, a floor shadow and studio reflections, Hologram draws every mesh in blue light with white edges in a dark room, and Both shows the two side by side with a line you can drag. All three work for any object, because they redraw the open model and never change it. In a small window the ring becomes a row at the bottom.

A new person gets a guide of four short steps from **Show me how**. It also starts by itself, without the first step, when they open their first object. **Menu** then **Show me how** opens it again.

FORM is staged like a film: the name appears out of light when it opens (click, press a key or choose **Skip** to go on), something stands under a cloth with the lights low while an object is made, and when it is ready the cloth takes its shape, slides off and the lamps come on row by row. An object that opens straight away has no cloth, only the lights. Click to skip. **Film sounds** in the menu turns the quiet sound on or off. With reduced motion switched on in the system settings these scenes are left out.

The code is in `src/look/`. It moves the existing buttons and panels to new places and keeps their ids. `setView('real' | 'hologram' | 'both')` in `src/main.js` is the one function that changes the view. Panels are light glass over `src/glass.css`, use each system's own font, and become solid if you turn on **Reduce transparency** (macOS) or turn off **Transparency effects** (Windows). Other features can fill these places: `#formSuggestions` under the search box, `#formTrust` and `#formWrongObject` at the top left, `#formNamePart` in the part panel and `#formStarters` on the home screen.

**Pepper’s Ghost** arranges four mirrored copies for a physical four-way reflection pyramid; a screen alone does not create a floating image.

**Galaxy background** in the menu replaces the room with a slowly turning galaxy, with a new mix of objects drifting through it on every visit, and five small scenes of what FORM does: a motor coming apart, a hologram, a planet cut open, a camera with its parts named, and a 3D printer at work. They fly far back when a model opens. It is off until you turn it on. It stands still when the system asks for reduced motion, and pauses while a model is being built. The code is in `src/space/`.

Sound is made on this computer to match the object: a heart goes lub-dub in time with its valves, a drill whines, a clock ticks. These are not recordings. An object that makes no sound of its own, such as a chair, stays silent and says so. The sound gets quieter while the teacher talks. **Sound level** raises or lowers playback. **Find open sound** searches Wikimedia Commons for reusable recordings and shows the file license/artist; choosing one plays the recording. Internet access is required for that search, and the built-in sound remains available offline. **Add sound file** plays a recording you provide.

Human anatomy comes from BodyParts3D reference meshes, so its organs, bones, and vessels are separate real shapes. FORM does not simulate blood flow, nerve signals, or other physiology.

## Parts, Q&A, and exports

Use **Parts** to search the model inventory and focus a component. X-ray and explode views help inspect the assembly. In a part card, **Ask about this part** listens for a spoken question, sends its text and current study notes to the local Ollama model, shows source links, and reads the answer aloud in the voice you chose. FORM never changes to another voice: if yours cannot speak, the words are shown instead.

Open **More** for:

- **Export GLB** — save the current assembly with hologram effects removed.
- **Design, test, print** — press **Design and test** on the home screen, choose a wall hook, shelf bracket, bridge beam, phone stand, or pair of gears, and set its sizes. Load it until it breaks, see where and why, improve it, and save it for a 3D printer. The strength comes from handbook values and school beam theory, so test a real print before you trust it.
- **3D print** — save a 3MF for Bambu Studio, Orca Slicer, PrusaSlicer, or Cura, or an STL without colours. Choose the longest side in millimetres, the bed, one assembled piece or a kit of flat parts, and how many filament colours to use. FORM makes CAD curves smoother for the chosen size, closes surface faults, leaves out parts under 0.8 mm, and says when something is too big for the bed. Bambu Studio 2.5 and later reads the colours and asks you to confirm them; in older versions, set each part's filament by hand.
- **Export STEP** — save the real-size CAD solids for FreeCAD, Fusion, or another CAD app. Anatomy has no STEP file because it is mesh data.
- **Export manifest** — save part names, local anchors, explode vectors, descriptions, material notes, sound keys, research citations, and the selected open sound’s license/artist/source as JSON.
- **Export research sheet** — save a printable HTML summary; use the browser’s print dialog to save it as PDF.
- **Save screenshot** — capture the model view and, in gesture mode, the camera and hand overlay.
- **Record clip** — record the 3D view as WebM.
- **Quality** — switch between high and fast rendering presets.

Validate an exported GLB and its companion manifest with:

```sh
python3 tools/validate_asset_contract.py object.glb object.manifest.json
```

## Generation limits

- Realistic models are made by artists, not manufacturers. Shapes can differ from the real product, and inside parts exist only where the artist made them.
- In a parts diagram, machine parts are simplified solids. A gear or housing has the right kind of shape and position, not the exact profile of a real product.
- FORM marks a dimension as sourced only when it matches a figure in a source it read. A matching sentence is evidence, not certification.
- Hunyuan3D-2 Mini infers one outer shape from an image. It adds no internals, dimensions, or texture.

### Open-source components for separate parts

`src/credits.json` is the full list that the About window shows. A test checks that every bundled file and texture is in it, with a licence that fits GPL-3.0-or-later.

| Component | Use | License |
| --- | --- | --- |
| [Objaverse 1.0](https://huggingface.co/datasets/allenai/objaverse) | Realistic models | List ODC-By 1.0, each model CC BY, CC BY-SA, or CC0 |
| [Kokoro 82M](https://huggingface.co/hexgrad/Kokoro-82M) through [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) | FORM's voices | Apache-2.0 model, MIT code; it uses phonemizer and eSpeak NG, GPL-3.0-or-later |
| [Mediabunny](https://mediabunny.dev) | Writes the story films as MP4 files, `vendor/mediabunny` | MPL-2.0, unchanged |
| [CLIP ViT-B/16](https://huggingface.co/Xenova/clip-vit-base-patch16) | Checks preview pictures | MIT |
| [Poly Haven studio_small_09](https://polyhaven.com/a/studio_small_09) | Studio lighting | CC0 1.0 |
| [Poly Haven Empty Warehouse 01](https://polyhaven.com/a/empty_warehouse_01) | The place behind the object | CC0 1.0 |
| [build123d](https://github.com/gumyr/build123d) | CAD solids, STEP and GLB | Apache-2.0 |
| [BodyParts3D 4.0](https://dbarchive.biosciencedbc.jp/en/bodyparts3d/lic.html) through [human-atlas](https://github.com/ashemag/human-atlas) | Segmented human anatomy | Data CC BY 4.0, code MIT |
| [ambientCG](https://ambientcg.com/license) | Surface textures | CC0 1.0 |
| [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) | QR code for sharing | MIT |
| [fflate](https://github.com/101arrowz/fflate) | Packs AR files | MIT |

Keep the BodyParts3D credit when you share an anatomy model. FORM writes it into the manifest.

Sculta can build editable, named primitive assemblies for quick previews. It topology-checks those solids, but their shape and dimensions remain illustrative. For anatomically or mechanically exact models, use a source GLB or measured data whose accuracy and provenance you can review, then open it in FORM with a companion manifest. FORM preserves that source record; it does not certify it.

The app’s pipeline check evaluated boxes, spheres, cylinders, cones, pipes, gears, toruses, and the ribbed, perforated, slotted, panelled, spoked, and treaded Sculta details. These all produced watertight solids in the local engine. That confirms the Sculta WASM path runs; its visible limitation is the recipe’s primitive geometry, not the mesh exporter.

Sculta is pinned to [`sculta-3d` 0.4.7](https://github.com/wrong-nebula/sculta) and is licensed [GPL-3.0-or-later](https://github.com/wrong-nebula/sculta/blob/main/LICENSE). Review that license before distributing the app or bundling the Sculta runtime.

## Logo and icons

The FORM logo is three metal blades, blue, white and gold, turning into one form. The files are in `brand/`:

- `form-logo.png`: the full picture, used for the larger icons
- `form-logo-small.png`: a closer, brighter version, used for icons of 64 pixels and below
- `form-icon-1024.png` and `form-icon.png`: the app icon with rounded corners, large and small
- `form.icns` for macOS, `form.ico` for Windows, and `favicon.png` and `apple-touch-icon.png` for browsers and phones

Both pictures are 3D renders. To change them, edit `tools/logo/blades.py` and render it with Blender, using the two commands at the top of that file. Afterwards run `node tools/build_icons.mjs` on a Mac with Google Chrome to remake the icons.

## License

Copyright (C) 2026 Venkat Danush Akula.

FORM is free software: you can redistribute it and/or modify it under the terms of the GNU General Public License as published by the Free Software Foundation, either version 3 of the License, or (at your option) any later version. It comes without any warranty. See [LICENSE](LICENSE) for the full terms.

This license covers FORM’s own code. Third-party parts keep their own licenses:

- **Sculta** (GPL-3.0-or-later) is loaded directly by FORM, so FORM uses the same license.
- **three.js** (MIT) is included in `vendor/three` with [its license](vendor/three/LICENSE).
- **MediaPipe** (Apache-2.0) runs hand tracking and is downloaded when gesture mode starts.
- **Electron** (MIT) and **uv** (MIT or Apache-2.0) are part of the desktop apps.
- **Hunyuan3D** is an optional separate download under Tencent’s own license. It is not part of FORM and is not covered by the GPL.
- **BodyParts3D**: “BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International”. Keep this credit with any anatomy model you share.
