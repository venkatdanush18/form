# FORM source geometry and accuracy workflow

## What makes a detailed model trustworthy

Text research can identify a part and explain what it does. Image-to-3D can infer a visible outer shape. Neither proves that a mesh contains the described internal parts or matches measured dimensions. FORM keeps those outputs separate.

For a model that needs engineering or anatomical detail, start from source geometry: a segmented anatomy atlas, a published research mesh, manufacturer or facility CAD, a measured scan, or CAD built from a documented drawing. Check the source’s license and scale. Keep every part as a named object, then export a GLB and a companion FORM manifest. Use Blender or FreeCAD for assembly and inspection; use a domain simulation tool when the requested behavior is physical.

FORM can load the named GLB parts and attach the manifest’s descriptions, systems, sources, evidence, materials, dimensions, sound keys, and attribution. FORM checks that each named manifest part maps to a named GLB node and reports unmatched or ambiguous nodes. It does not independently certify the source, real-world scale, tolerances, anatomy, or physics. A label such as “verified” must be backed by the cited source and a human review.

## Open source starting points

Check each asset’s current license and metadata before redistribution. A project or database being open does not automatically make every downloaded model public domain.

| Need | Starting point | Best use and limits |
| --- | --- | --- |
| Separated human anatomy | [Z-Anatomy](https://www.z-anatomy.com/) | Open anatomical atlas work organized around Blender. Review the current download and license terms for the particular release. |
| Anatomical part meshes | [BodyParts3D / Anatomography](https://lifesciencedb.jp/bp3d/) | Structured human body-part data. Use the dataset’s own naming, references, and license metadata; check that its resolution matches the study. |
| NIH 3D models | [NIH 3D](https://3d.nih.gov/) | Search for anatomy and biomedical models. Check each model page for source, license, and what its geometry actually includes. |
| Patient-specific vascular flow | [SimVascular](https://simvascular.github.io/) | Open tools for vascular model construction and flow simulation from suitable image data and boundary conditions. It cannot infer a validated circulation from a text prompt. |
| General fluid simulation | [OpenFOAM](https://openfoam.org/) | Open CFD tools for a correctly prepared mesh, material properties, and boundary conditions. A visual flow animation alone is not a simulation. |
| Parametric engineering geometry | [FreeCAD](https://www.freecad.org/) and [CadQuery](https://cadquery.readthedocs.io/) | Build or inspect CAD from explicit measurements. Record drawing/source references, units, tolerances, and assumptions. |
| Assembly and GLB export | [Blender](https://www.blender.org/) | Organize separate named components, assign materials, add authored animations, and export GLB. Geometry accuracy still comes from its source. |
| PBR textures | [Poly Haven](https://polyhaven.com/license) and [ambientCG](https://ambientcg.com/license) | CC0 texture and environment libraries. These improve surface appearance; they do not validate the shape or dimensions. |
| Space and science models | [NASA 3D Resources](https://science.nasa.gov/solar-system/resources/3d-models/) | Useful for some scientific objects. Check the page’s attribution, reuse terms, and whether the model is a visualization or engineering source. |

For dams, vehicles, and nuclear facilities, there is no single open library that supplies complete, accurate internal assemblies for every design. Prefer the exact operator, manufacturer, regulator, or research project’s released CAD and drawings. If a suitable source is not public, FORM should show a clearly labeled educational schematic and list the unavailable dimensions and internals instead of filling them in as facts.

## Companion manifest contract

Select a `.glb` and its `.json` manifest together in FORM’s **Open source GLB + manifest** picker. Each `parts[].mesh_name` must match one uniquely named node in the GLB. Include one record per selectable component. An example record is:

```json
{
  "schema": "voir.object-manifest/v1",
  "object": {
    "name": "Example assembly",
    "description": "Source-backed study",
    "model_source": "source-assembly",
    "units": "mm",
    "metres_per_unit": 0.001,
    "asset_license": "License name or URL",
    "asset_credit": "Creator / institution",
    "citations": [{"title": "Dimensioned source drawing", "url": "https://example.org/source"}],
    "accuracy_note": "Dimensions transcribed from the cited revision of the source drawing."
  },
  "parts": [{
    "id": "component-a",
    "mesh_name": "Component A",
    "system": "Primary system",
    "parent": "Assembly",
    "summary": "Purpose and connection to neighboring parts.",
    "evidence": ["Drawing sheet 2, detail A"],
    "anchor_local": [0, 0, 0],
    "explode_vector": [1, 0, 0],
    "role": "Component function",
    "specs": {"dimensions": "120 × 80 × 45 mm", "materials": "304 stainless steel", "accuracy": "Source drawing dimensions; tolerance ±0.2 mm"},
    "sound_key": "servo",
    "sources": [{"title": "Dimensioned source drawing", "url": "https://example.org/source"}]
  }]
}
```

The manifest stores source claims; it does not make them true by itself. FORM marks imported source metadata as not independently verified. Keep units explicit and report nominal dimensions separately from tolerances. For a model without a physical scale, leave `metres_per_unit` null and say so.

## Recommended pipeline

1. Identify the exact object/version and required systems.
2. Find source geometry and source documents for those systems; record license and creator.
3. Compare each part against the source. Label missing geometry, inferred details, and unknown measurements.
4. Assemble named parts in Blender or FreeCAD. Add PBR textures from licensed sources and author animations or simulations separately.
5. Export the GLB and manifest. Open both in FORM, inspect each part, and confirm names, citations, scale, and materials.
6. Save the imported project to FORM’s local library. Export both GLB and manifest when sharing it.

**Build separate parts** automates an initial version of this work: it uses BodyParts3D meshes for human anatomy and build123d solids for other objects, and labels every size as sourced or estimated. That output, the Sculta preview, and the Hunyuan3D image shape are useful for an initial study, but they do not replace this source geometry pipeline.
