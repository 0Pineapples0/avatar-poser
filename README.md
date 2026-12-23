# avatar-poser

Pose your VRChat avatar's arms, legs and feet from your browser.

https://0pineapples0.github.io/avatar-poser/

## Avatar setup

You need a humanoid avatar with an Expressions Menu, a Parameters asset and 145 free synced bits. If you don't have a custom Action controller, import "AV3 Demo Assets" from the VRChat SDK samples first.

Back up your project. Put AvatarPoserSetup.cs in Assets/Editor, select your avatar and run Tools > Avatar Poser Setup. Upload, then use OSC > Reset Config in game.

## Running it

Install Python and run `py -m pip install python-osc` once.

After that, run `py bridge.py`, turn on OSC in VRChat and open the site in Chrome, Edge or Firefox. Allow local network access if asked, then tick "Posing on".
