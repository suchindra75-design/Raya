<img src="docs/images/raya-phone.jpg" alt="Raya's phone app: talking to it, switching things at home, and approving a message before it is sent">

# Raya

**A voice assistant that lives on my computer, does the work, and asks before anything risky.**

Say "okay Raya" and talk. It opens apps, clicks and types, finds files, drafts messages, reads what is on the
screen and answers out loud. Once it knows my voice it answers only to me, and it shows me a message, a deletion or a script before acting.

[What it does](#what-it-does) · [How it works](#how-it-works) · [Try it](#try-it) · [On your phone](docs/phone-app.md) · [Home control](docs/home-control.md)

## Why I built it this way

An assistant that can click and type for you needs to know three things: when to listen, who is talking, and when to
stop and ask. Most of my work here has gone into those three.

- **When to listen.** Raya sleeps until it hears its name. A small speech recogniser on the computer does that, so no sound leaves the computer while Raya is asleep.
- **Who is talking.** A voice gate compares each sentence with my enrolled voice before it is sent on. The TV and other people are dropped.
- **When to ask.** Sending, deleting, running code and shutting down show a card with exactly what will happen. It can be approved on the computer or the phone, and it declines itself if nobody answers.

## What it does

- **Works the computer:** apps, windows, volume, Wi-Fi, keyboard and mouse, and the browser.
- **Handles longer jobs:** looks at the screen, takes a step, checks the result and carries on.
- **Messages and calls:** finds the contact and fills in the message. I press Send.
- **Files:** finds, reads, summarises and organises them. Deleted files go to the Trash.
- **Sees:** answers questions about the screen or the camera.
- **Remembers:** names, preferences and projects, in a file on the computer.
- **Goes with me:** the [Android app](docs/phone-app.md) talks to the Mac over a private link.
- **Switches things at home:** a fan, lights, switches and charging ports on an [ESP32](docs/home-control.md), by voice or
  from the phone, even with the Mac off.

## How it works

```mermaid
flowchart LR
  mic([Microphone]) --> clean[Echo and noise removal] --> wake{Its name?} --> gate{My voice?} --> live[Gemini Live]
  phone([Android app]) --> live
  live --> tools[25 tools] --> card{Risky?}
  card -- no --> act[Do it]
  card -- yes --> ask[Ask me first] --> act
  tools --> brain[Model picker] --> models[Gemini and NVIDIA models]
  tools --> relay[Online switchboard] --> esp[ESP32]
  phone --> relay
```

**The model picker** ([core/brain.py](core/brain.py)) gives each background job a list of models from Gemini and NVIDIA. It
moves work away from one that is slow, overloaded or out of quota, and back once it has recovered.

**The switchboard** ([cloud/worker.js](cloud/worker.js)) is a small Cloudflare Worker. The ESP32 calls out to it, so
nothing in the house is open to the internet. A lamp in the app lights only after the board confirms it switched.

**The phone app** ([android/](android)) is plain Java with no libraries, under 200 KB. The light on the wall is drawn by a
shader that stops when nothing moves.

| Folder | What is in it |
|---|---|
| `main.py`, `ui*.py` | The voice session and the desktop window |
| `audio/` | Noise removal, wake word, voice recognition |
| `actions/` | What it can do, and the approval step |
| `core/` | Model picker, speech engines, its instructions |
| `dashboard/`, `android/` | The phone side |
| `home/`, `cloud/`, `firmware/` | Home control: Mac, online part, ESP32 |
| `tests/` | More than 200 automated tests |

## Try it

You need Python 3.11 or 3.12, a microphone and a free [Gemini API key](https://aistudio.google.com/apikey).

```bash
git clone https://github.com/suchindra75-design/Raya.git
cd Raya
pip install -r requirements.txt
python main.py
```

Raya asks for the key the first time. An NVIDIA key is optional and adds more models for background work.

I build and test on macOS. There is code for Windows and Linux too, but it gets far less testing.

## Where it stands

- **Working on my Mac:** voice, computer control, approvals and the model picker.
- **Working on my phone:** the Android app and its Home tab. Talking to the Mac from anywhere needs a private Tailscale link.
- **Built, waiting for hardware:** home control is tested from the phone through to a simulated board. A real ESP32 is next.
- **Next:** more of the background work on the model picker.

## Licence

Non-commercial use, CC BY-NC 4.0. Details and third-party notices are in [LICENSE.md](LICENSE.md).
