# Algorithm 1 Specification (ASD-STE100)

This document specifies Algorithm 1 from Simon Tatham for The Hat tiling. Algorithm 1 expands a random root `Metatile` top-down and prunes branches outside the target `Viewport`.

## 1. Approved Technical Glossary

Each technical term in this document has one fixed meaning.

| Category | Term | Fixed Meaning |
| :--- | :--- | :--- |
| Technical Noun | `RootMetatile` | Top-level `Metatile` (`H`, `T`, `P`, or `F`) at `rootLevel` |
| Technical Noun | `ChildBranch` | Subtree generated from one child of a `Metatile` |
| Technical Noun | `SafeMargin` | Extra radius added to cover leaf `HatTile` protrusion |
| Technical Noun | `PruneBox` | Circle or bounding box tested against the target `Viewport` |
| Technical Noun | `FloatDrift` | Position gap caused by rounding floating-point coordinates |
| Technical Noun | `Stepper` | State machine that advances recursion one node per step |
| Technical Verb | `Expand` | Replace a `Metatile` node with its disjoint children |
| Technical Verb | `Prune` | Discard a `ChildBranch` when its `PruneBox` misses the `Viewport` |
| Technical Verb | `Quantize` | Truncate a floating-point number to `mantissaBits` precision |
| Technical Verb | `Emit` | Add a visible `HatTile` leaf to the output list |

## 2. Purpose and Limitations

Algorithm 1 generates a finite random patch inside a `RootMetatile` without visiting off-screen branches.

1. Choose `rootLevel`, `seed`, and `Viewport` rectangle.
2. Select a `RootMetatile` using stationary weights or manual user choice.
3. Place the `Viewport` inside the interior region of `RootMetatile`.
4. Descend through the disjoint `HTPF` hierarchy and `Prune` external branches.

This method has two limitations for The Hat tiling. First, you must fix `rootLevel` before generation starts. Second, distortion near `Metatile` borders makes uniform random window placement difficult.

## 3. Floating-Point Drift Demonstration (`createFloatDriftDemo`)

The engine provides a naive geometric simulation to show why floating-point inflation fails.

1. Set `mantissaBits` between `10` and `53`.
2. Disable pruning when measuring raw inflation cost.
3. At each substitution step, compose affine matrices in floating-point arithmetic.
4. `Quantize` every matrix component to `mantissaBits` precision after each multiplication.
5. Measure the maximum vertex gap between shared corners of adjacent `HatTile` polygons.
6. Count total generated `HatTile` polygons and compare them against visible polygons inside `Viewport`.

## 4. Recursive Pruning Session (`createRecursiveSession`)

The `Stepper` executes Algorithm 1 as a sequence of discrete events for live inspection.

### 4.1 Node States

Every node in the recursion tree has one state value:

* `pending`: Waiting in the active stack or queue.
* `active`: Currently tested against the target `Viewport`.
* `expanded`: Intersects the `Viewport` and schedules child nodes.
* `pruned`: Fails the `Viewport` intersection test and stops descending.
* `leaf`: Reaches a base `HatTile` and tests final polygon intersection.

### 4.2 Step Execution Rules

1. Pop the next node from the traversal stack.
2. Compute its world `PruneBox` using center, outline radius, and `SafeMargin`.
3. Test if `PruneBox` overlaps the `Viewport` rectangle.
4. If the test fails, mark the node as `pruned`.
5. Add all descendant leaves under a `pruned` node to `prunedLeavesSaved`.
6. If the test succeeds and the node is a `Metatile`, mark it as `expanded`.
7. Push all disjoint children of the expanded `Metatile` onto the stack.
8. If the test succeeds and the node is a `HatTile`, mark it as `leaf` and `Emit` it.

## 5. Completeness Guarantee

The `SafeMargin` equals the maximum distance from any `Metatile` outline to its protruding leaf `HatTile` vertices. Therefore, if a `HatTile` intersects the `Viewport`, its parent `PruneBox` always intersects the `Viewport`.

Running `createRecursiveSession` with pruning produces the exact same visible `HatTile` set as an unpruned full expansion.

## 6. Interactive View Component (`algo1-view.js`)

The `algo1-view.js` module builds two reusable interfaces from `common/canvas-renderer.js` and `algo1-engine.js`.

1. Call `mountProblemComparator(container)` to render floating-point drift cracks and wasted tile ratios in Chapter 1.
2. Call `mountAlgorithm1Simulator(container)` to render the synchronized canvas and live SVG recursion tree in Chapter 4.
3. Provide Step, Auto, Reset, New Seed, and Root Level controls in the simulator interface.
