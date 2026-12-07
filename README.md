# Vehicle Physics Laboratory

Browser-based vehicle physics lab built with **React**, **Vite**, **TypeScript**, **Three.js**, and **Rapier 3D** (`@dimforge/rapier3d-compat`).

**Current milestone:** Stage 1 — one **double-wishbone front corner** on a **quarter-car bench** (vertical chassis slider, kinematic wheel lifter, physical coilover, `roundCylinder` wheel collider). Raycast suspension has been removed.

## Run locally

```bash
npm install
npm run dev
```

Open the URL printed by Vite (typically `http://localhost:5173`).

```bash
npm run build    # production build
npm run preview  # preview production build
```

## Controls

| Input | Action |
|--------|--------|
| W / Arrow Up | Throttle |
| S / Arrow Down | Brake |
| A / D or Arrow keys | Steer |
| Space | Handbrake (rear-biased) |
| R | Toggle forward / reverse |
| Backspace | Reset vehicle |
| Mouse wheel | Zoom (orbit mode) |
| Drag (orbit mode) | Orbit camera |

On-screen sliders provide throttle, steer, and brake for pointer devices.

## Implemented physics features

- **Two-section chassis**: Front and rear Rapier rigid bodies joined by a **revolute joint** along local **Z** (roll twist), with **±8°** joint limits.
- **Manual torsional spring-damper**: Restoring torque via `addTorque` (not Rapier joint motor); live twist angle and torque telemetry.
- **Raycast suspension** (4 wheels): Spring-damper, travel limits, bump stops; rays filtered to terrain via collision groups.
- **Tire vertical compliance** in series with suspension; compression split; visual tire squash from calculated compression.
- **Brush tire model** (`ITireModel`): Slip ratio, slip angle, friction circle, relaxation filtering, per-surface friction multipliers.
- **Wheel rotational dynamics**: Drive / brake / rolling resistance; no wheel colliders (no double-counted friction).
- **AWD drivetrain**, speed-sensitive Ackermann steering, handbrake, reverse toggle.
- **Fixed timestep** physics at **120 Hz** with interpolation and spiral-of-death guards.
- **Test terrain**: Flat pad, bumps, cross-axle articulation pads, friction test strips (asphalt → ice).

## Known limitations (v0.1)

- Series damping is a **quasi-static approximation**, not a full unsprung-mass tire model.
- **Linear** slip stiffness (brush); no Pacejka/Fiala yet.
- **Box** chassis colliders; raycast suspension only (no control arms or hub bodies).
- Very high **torsional stiffness** may need smaller steps or lower slider values for stability.
- Procedural visuals only; no backend or persistence.

## Project layout

See `src/physics/`, `src/rendering/`, `src/components/`, and `src/telemetry/` as described in the project brief.