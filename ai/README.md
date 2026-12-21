# Audiograph AI bridge

## Autopilot local planner

Autopilot's **Local AI → Connect** uses a locally installed Ollama vision model.
This is separate from the diffusion bridge below. Install [Ollama](https://ollama.com/),
then download a vision model, for example:

```bash
ollama pull qwen2.5vl:3b
```

Allow the Audiograph page's origin. For the Ollama macOS application:

```bash
launchctl setenv OLLAMA_ORIGINS "https://vladimirpetkovic.github.io,http://127.0.0.1:8766"
```

Quit and reopen Ollama after changing its environment. With the CLI instead,
quit the Ollama app first and run:

```bash
OLLAMA_ORIGINS="https://vladimirpetkovic.github.io,http://127.0.0.1:8766" ollama serve
```

Reload Audiograph, allow local-network access if the browser asks, and click
**Connect** once. The planner discovers an installed local vision model; it does
not download models or use Ollama cloud models. A specific installed model can
also be selected with `pro.autopilot.planner.connect('model:tag')`.

Create and live Autopilot then plan automatically from the feature catalog,
template references, recent subjects and saved preferences. Proposed recipes are
validated, rendered offscreen at quiet/normal/peak audio, checked for rendering
defects, and ranked by the vision model using three-frame preview strips. The
current scene keeps playing during inference; a rejection or error keeps it.
**Like** and **Avoid** provide optional recipe-level feedback for future model
prompts; an exact avoided recipe cannot be selected again. No model weights are
trained. Validated recipes and feedback persist
in this browser's local storage. Preview images are sent only to loopback Ollama
and are not stored. No audio files, microphone streams or project assets are sent.
Disconnect restores the rule-based generator.

The planner never executes model-written code or shaders. Its feature choices,
property ranges, effect budgets, graph validation and pixel rejection checks
remain enforced by Audiograph. Vision ranking is subjective, not a guarantee of
good taste. Inference latency and GPU contention depend on the local model and
hardware. If connection fails, check Ollama, the installed model, origin settings
and browser local-network permission; the error is shown in Autopilot.

## Live diffusion

A small local server that lets **Audiograph Pro** restyle its live output with a fast
diffusion model in real time. The browser streams frames over a WebSocket; the bridge
runs image-to-image (optionally guided by a Canny or depth ControlNet) and sends each
frame back.

## Start it

macOS: double-click `start.command` or run it from a terminal:

```bash
./start.command                 # real models (first run installs PyTorch etc.)
./start.command --mock          # no AI: fake effect to test the connection
./start.command --preload sd-turbo
```

The first run creates a Python 3.12 environment in `~/.audiograph-ai/venv` (outside the
repo). It uses `uv` if available, otherwise `python3 -m venv`. Requirements are
reinstalled only when `requirements.txt` changes.
When the banner appears, paste the URL (default `ws://127.0.0.1:7861`) into the AI node
in Audiograph Pro.

Manual install: `pip install -r requirements.txt && python bridge.py`.

## Models

All models download from Hugging Face on first use (status messages show progress in
Audiograph). They are cached in `~/.cache/huggingface`.

| id | base | ControlNets (canny / depth) | notes |
|---|---|---|---|
| `sd-turbo` | stabilityai/sd-turbo | thibaud/controlnet-sd21-{canny,depth}-diffusers | fastest, 512px native |
| `sdxl-turbo` | stabilityai/sdxl-turbo | diffusers/controlnet-{canny,depth}-sdxl-1.0-small | sharper, slower |
| `lcm` | Lykon/dreamshaper-8 + LCM-LoRA | lllyasviel/control_v11p_sd15_canny, control_v11f1p_sd15_depth | try 4 steps, guidance 1–2 |

Depth uses `depth-anything/Depth-Anything-V2-Small-hf`. The bridge uses the TAESD
tiny VAE for speed (`--full-vae` turns it off). It keeps 2 models loaded and evicts the
least recently used one.
fp16 is used on MPS and CUDA. CPU uses fp32 and is very slow.

Notes: the bridge needs at least one denoising step, so it raises the step count when
`steps × strength < 1`. Negative prompts only apply when guidance > 1 (turbo models
default to 0). Prompt mixing blends the cached text embeddings of `prompt` and `prompt2`.

## Flags

| flag | default | |
|---|---|---|
| `--host` | 127.0.0.1 | bind address; `0.0.0.0` lets other machines connect |
| `--port` | 7861 | |
| `--mock` | off | no torch; returns a posterized, hue-shifted frame (needs only websockets + pillow) |
| `--preload MODEL…` | none | load models at startup instead of on the first frame |
| `--full-vae` | off | full VAE instead of TAESD |
| `--device` | auto | `auto`, `mps`, `cuda` or `cpu` |

## Remote GPU box

On a Linux or Windows machine with an NVIDIA GPU, run:
`pip install -r requirements.txt && python bridge.py --host 0.0.0.0`
(install the CUDA build of torch first if needed). Then enter `ws://<gpu-box-ip>:7861`
in Audiograph. Pages served over https (GitHub Pages) can still reach
`ws://127.0.0.1`. For a **remote** plain-`ws://` host, browsers may block mixed content.
Use an SSH tunnel to work around this:
`ssh -L 7861:127.0.0.1:7861 gpu-box` and keep using `ws://127.0.0.1:7861`.
You can also put the bridge behind a TLS proxy (`wss://`).

## Protocol test

`python test_bridge.py` starts the bridge in `--mock` mode on a random port and checks
hello, frame, error handling and stale-frame dropping.

## Troubleshooting

- **Can't connect**: check that the terminal shows the banner and the port matches. Another
  process may already use 7861; try `--port 7862`.
- **First frame takes long**: the model is downloading (SD-Turbo is about 2.5 GB, SDXL-Turbo
  about 7 GB) or warming up. Later frames are fast.
- **Black or NaN images on SDXL with `--full-vae`**: the fp16-fix VAE is already used. Try
  `--device cpu` to confirm the problem is fp16-related.
- **Out of memory**: use a smaller size, or keep one model in use (2 stay cached).
- **Reinstall**: delete `~/.audiograph-ai` and run `start.command` again.
