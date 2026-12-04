# Precision fabrication increment — Draft/HOLD

Base: accepted main 50c2835f9b8eb6006fd7497c8b75d72085f9ecc0, PR #31. The independent documentation PR #32 is untouched.

## Owner workflow

- Select a closed sketch or a group; Sketch → Rectangular pattern creates independently editable copies at an exact XY pitch. Circular placement rotates centres around a numeric datum but does not rotate profiles. Mirror copies reflect across x = datum or y = datum. Offset copies preserve the original; supported rectangle offsets use square corners, circles and slots retain analytic radii. No live parametric pattern relationship is implied.
- Start a new sketch; draw a rectangular outer contour and one or more internal circular or rectangular holes. Ctrl-select all and choose Model → First plate with holes. Enter signed Z/depth. A unique outer rectangle must strictly enclose every hole; overlapping/touching hole bounding boxes, unsupported contour types and existing solid history are deliberately refused. The worker must return the analytic volume and bounds before one atomic history commit.
- File → Engineering specimens opens eight useful editable examples. Selecting Apply replaces the current project as one undoable edit **only** after worker volume and bounds checks. Save your current project first if you want an independent file.
- File → Export sketch SVG/DXF exports authored XY entities, including open paths and contours used at different Z depths. This is **not** a projection of the final B-rep, planar Boolean region, machining profile or toolpath. SVG uses mm and a Y flip; DXF uses right-handed XY, $INSUNITS=4 (mm), LINE/CIRCLE/ARC, a minimal ASCII R2000 subset. Independent reader compatibility remains unqualified. Dimension summary JSON includes authored dimensions, feature starts and ends. Existing STEP export still originates from the actual worker B-rep.

## Evidence boundaries

Unit tests and real browser tests are included, with analytic reference volumes and bounds, kernel replay, native save/reopen, undo/redo, and STEP framing. STEP framing is not independent STEP readback. Volume/bounds are not a complete B-rep topology validity check. CI outcomes must be inspected on the candidate SHA. No local browser execution, portable Windows extraction, independent STEP/DXF reader, tolerance qualification, fabrication readiness or owner acceptance is claimed by this document.

Not implemented: general planar arrangement, arbitrary arcs, tangent/parallel constraints, trim/extend, general contour offset, nested islands, arbitrary overlap Boolean regions, associative patterns, independent-body modeling, fillet/chamfer, DXF import, standalone portable launcher, performance instrumentation or worker restart.

## Independent STEP gate

A dedicated PR workflow checks out the exact head, exports all eight specimens through real Chromium/WASM, then reopens those exact bytes in an independent native OCCT reader (CI-only `cadquery-ocp==7.8.1.1.post1`; no product dependency). `scripts/verify_precision_step.py` independently specifies analytic dimensions, checks B-rep validity, one solid, volume, bounds and SHA-256 per file, and preserves failures in JSON. The gate is not a production manufacturing certification, and its execution status must be read from Actions.

## Region forest extension

Supersedes rectangular-only initial region scope: strict analytic circle/rectangle containment forest, alternating islands and disjoint roots. Crossing/touching boundaries and the 1e-6 mm exclusion band fail closed. These are finite-double predicates, not formal exact arithmetic. A three-solid independent STEP reference has been added; qualification awaits execution.

## DXF extension

Export uses LWPOLYLINE for closed/open straight profiles, native CIRCLE and analytic LINE/ARC for slots. Import accepts explicit-mm ASCII LINE, CIRCLE and straight LWPOLYLINE only (exact axis-aligned rectangular loops regain rectangle parameters), rejecting unsupported ARC including exported slots, nonplanar coordinates, widths, bulges, implicit units and incomplete input. Import replaces the sketch as one undoable edit. Independent reader compatibility still requires execution. These provisions supersede the initial import limitation.

## Portable evaluator

A Windows x64 qualification workflow checks out the PR head, builds the local static bundle, packages a pinned Node 22.16.0 runtime and loopback-only dependency-free server, verifies extracted payload hashes and source SHA, then runs the real Firefox golden and precision campaigns against the extracted directory. A package is uploaded only if extraction and browser acceptance succeed. It is an internal owner evaluator; dependency licensing/source compliance and release authorization remain separate. No system install, firewall changes, or external application requests are intended.

## Transactional extrusion and worker recovery

New Add/Cut operations now preflight the exact candidate in the existing worker, reject invalid/non-positive-volume results, and commit only if source, selection and numeric inputs remain current. Preflight results may be reused only for identical canonical documents. Legacy retrospective editing still uses last-valid-display recovery. Worker requests are generation-fenced, bounded to 12 pending calls, time out at 180 s, and reject on worker failure; retry or Model → Restart CAD kernel starts a fresh worker. Timings expose validation, initialization, replay (including any history meshes), final meshing, worker total and round trip separately. They are diagnostics, not a performance acceptance claim. Synthetic worker fault tests and real restart/measure browser witness added.

## Qualification campaign repair

The first portable attempt (55ac46d9 / run 47436068970) built and packaged, validated extracted files and started the server, but PowerShell/npm stripped the Playwright --grep option and reported no tests. The corrected workflow invokes the Playwright CLI through Node directly; prior failure is retained. All PR qualification checkouts use the exact head SHA. Independent DXF readback via pinned CI-only ezdxf checks actual circle/panel/slot fixture exports, units, entity counts and analytic geometry. No pass is claimed until executed.

## Analytic drafting increment

Existing schema-v1/v2 projects retain their format and meaning. A v2-compatible additive `arc` profile stores centre, radius, start angle and positive CCW sweep; older application versions reject the new kind rather than approximate it. Sketch → Circular arc creates an exact open curve; Tangent arc creates a one-shot tangent continuation from a selected two-point line. Arc hit testing, endpoints, midpoint/radius handles, mirror/offset, SVG and DXF ARC import/export are analytic; arcs are not closed and cannot be extruded. Imported slot line/arc entities are independent open curves, not reconstructed slots. Align / trim / extend line acts on standalone two-point paths: one-shot horizontal, vertical, parallel, perpendicular and finite-reference intersection. No live constraint solver or mixed curved-region extraction is claimed. Existing source profile IDs remain intact.

## In-worker geometric B-rep checks

The pinned replicad v1.1.0 declarations at upstream tag `v1.1.0` expose `BRepCheck_Analyzer` (including exact curve checking) and `TopExp_Explorer`. The worker now rejects null/invalid/non-positive-volume/non-solid output before mesh publication or STEP export, counts actual solid topology, and requires analytic region/specimen solid-count agreement before commit. This is a native CAD-kernel validity check, not a formal proof or manufacturing certification. The new zero-volume-cut browser witness requires no mutation of native document or committed volume on refusal.

## Precision UX and scaling

Intersection snap uses finite analytic segment/circle/arc and slot-boundary intersections. An immutable document-keyed index excludes moving profiles; it refuses intersection work above 16,000 primitives or 96 local candidates and keeps the existing endpoint/grid fallback. Sketch → Cycle selection at last pointer selects through overlapping profiles without altering the document. A validated region command highlights its even/odd area in the Sketch view before committing. A dedicated bounded Chromium scaling campaign records actual 10, 100, 500 and repeated 10 feature replay, analytic volume agreement, worker phase timings, round trip and sketch draw time; adverse results are retained.

### First part, from empty

File → New project; draw a rectangle and edit exact width 100, height 60. Draw a circle within it, radius 5, and use a rectangular pattern to create a second hole. Select the outer rectangle plus both circles; Model → First plate with holes; set Start Z 0 and Depth 8. The highlighted region and analytic reference are checked against the worker before committing. Save the native project and export STEP. Open the STEP in an independently qualified reader before relying on dimensions; no fabrication or safety qualification is implied.
