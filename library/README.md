# Ready objects

`index.json` lists the objects that FORM opens without its 3D tools, without an AI and, when `bundled` is true, without the internet. The page reads it directly, so adding an object needs no code.

| Field | Meaning |
|---|---|
| `id` | Folder name: `library/<id>/manifest.json`, and `model.glb` when it is bundled |
| `name`, `also` | The name people see, and other names that mean exactly this object |
| `kind` | `reference-anatomy`, `cad-assembly` or `artist-model`, as in the manifest |
| `group` | The shelf it stands on |
| `picture` | An address in this repository |
| `credit`, `licence` | Shown with the object |
| `bytes` | Size of `model.glb` |
| `bundled` | `true`: the model is in this folder. `false`: it is downloaded from `url` on the first tap, then kept |
| `url` | An `https` address of the `.glb`, on a host that lets web pages read it (CORS) |
| `lesson` | `true` when `library/<id>/lesson.json` exists. "How it works" and "Learn" then use it without an AI. A step without a `source` is shown as not checked |
