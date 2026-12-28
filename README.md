![Diecast Diorama Maker: a grid of printable scenes for 1/64 cars, with one module lifted out](docs/images/cover.jpg)

# Diecast Diorama Maker

**Your 1/64 cars deserve better than a shelf. Design their world, print it in 3D, and change it whenever the collection grows.**

### [▶ Play it on Aleph](https://alephstore.app/#/game/b35618d4-2fed-4619-b5c2-ed245cda0468)

Free, in your browser, with nothing to install. To export files for your 3D printer, [run it from this repo](#run-it).

[Run it](#run-it) · [Your first module](#your-first-module) · [Printing guide](#printing-guide)

You know the feeling. You hunt down the casting, open the box, admire it for a minute... and then it goes on the shelf, lined up with all the others.

Give it a place to live. A desert gas stop at Mile 88. A rainy alley with a ramen bar and glowing vending machines. A pit garage, a snowy pass, a barn with something special parked outside. Diecast Diorama Maker turns your display case into a miniature world built around your cars, ready to 3D print.

![A row of three modules at night: ramen alley, desert gas stop and pit garage](docs/images/night-row.jpg)

## What it does

### One car, one module

Your display is a grid of small scenes that lift out one by one. Got a new car? Design its module, print that one and drop it in. The rest of your display stays exactly where it is.

![The app showing a full display with nine modules](docs/images/your-display.jpg)

### Made for your case

Enter the size of your acrylic box, cabinet, shelf or table, and the grid fills in by itself. Add your real cars, 1 to 4 per module, with their real measurements. The app warns you if something won't fit before you spend any filament.

### 12 scenes, or any you can describe

Farm, city street, parking lot, seafront, podium, snowy pass, palace, pit garage, forest, desert, workshop and space hangar. Or write something like "1970s mountain road with a log cabin" and let AI design the module.

| Pick a scene | Describe your own |
| --- | --- |
| ![Scene picker](docs/images/scenes.jpg) | ![Designing a module from a written description](docs/images/describe-a-module.jpg) |

### Turn off the room lights

Street lamps and floor lights take real LEDs. The cable channels are already inside each module, and you get a wiring plan and a shopping list.

| Lights on | Wiring plan |
| --- | --- |
| ![The display with its lights on](docs/images/lights-on.jpg) | ![The cable route under the modules](docs/images/wiring.jpg) |

### Cars that fly

Put a car in mid-jump on a tilting stand, inside a module or on its own base. The screw that came with the car's original base holds it in place.

| In a module | On its own base |
| --- | --- |
| ![A red car jumping over a desert road](docs/images/action-pose.jpg) | ![The standalone action stand](docs/images/stand.jpg) |

### Ready for your printer

- STL for any printer, or 3MF with four separate colors for multicolor ones
- 35 printers built in, from Bambu Lab, Creality, Prusa, Elegoo, Anycubic and Snapmaker, or enter your own bed size
- Designed to print without supports
- Keeps track of what you've printed and what needs a reprint
- English and Spanish

## Run it

Just want to play? [Open it on Aleph](https://alephstore.app/#/game/b35618d4-2fed-4619-b5c2-ed245cda0468).

To export STL and 3MF files, run your own copy. There is nothing to install or build.

1. Download this repo with **Code > Download ZIP** and unzip it, or clone it:

   ```bash
   git clone https://github.com/psytechvr/diecastdioramamaker.git
   ```

2. Open `index.html` in your browser.

To host it, upload the files to any static web host. The 3D library and the fonts are included, so everything except AI design works without a connection.

Your project saves by itself in your browser. Use **Settings > Export** to back it up or move it to another device.

## Your first module

1. **Display:** choose your case or shelf, enter its size and pick your printer.
2. **Module:** tap a spot in the grid, then add your cars. Measure them with a caliper.
3. Pick a scene, or press **New module from a prompt**.
4. **Print:** download one base and one module, and print them first to check the fit.
5. Press **I printed it** in **Module**. If you change its car or scene later, only that module comes back as **Reprint**.

A short tour walks you through all this the first time you open the app.

## Printing guide

| | Modules and bases | Action stand |
| --- | --- | --- |
| Material | PLA or PETG | PETG |
| Layers | 0.2 mm | 0.16 mm or finer |
| Walls | 2 | 4 |
| Supports | None | None |

### Putting the action stand together

1. Slide the clip into the channel under the plate.
2. Put the plate under the car, between the wheels, with the slot over the car's screw hole. The car needs at least 15 mm between its left and right wheels.
3. Stack the spacers on the screw and tighten by hand until it's snug. The **Stand** tab works out which spacers to use, so the screw doesn't go deeper into the car than it did in its original base.
4. Push the post into the base.
5. Push the joint's toothed pegs into the ring on the post and the ring on the clip, each at the angle you want. Each axis has five positions, 20° apart.

To change the pose, pull the peg out, turn it and push it back in.

The teeth are small, so print the joint parts first and check them. If a peg is loose, set **Peg fit** to **Tighter**. If it won't go in, use **Looser**.

### Lights

The lights run on 5 V USB. Give every LED its own resistor, use a protected charger and insulate each joint. Have someone who knows electronics check the wiring before you leave it plugged in.

## AI design

AI design is optional and uses your own [OpenRouter](https://openrouter.ai) API key.

1. Create a key at OpenRouter and give it a spending limit.
2. Paste it in **Settings > Design engine** and press **Authorize**.
3. Choose a model.

The key stays in your browser and is only sent to OpenRouter. It is never saved in your project or in exported files. Your descriptions and car names go to OpenRouter and the model you choose.

## How it's built

Plain JavaScript and [three.js](https://threejs.org), with no framework and no build step.

| File | What's in it |
| --- | --- |
| `index.html` | Page and styles |
| `app.js` | Interface, projects, 3D view, AI design, tour |
| `geo.js` | Geometry engine: modules, bases, wiring channels, action stand, STL and 3MF export |
| `scenes.js` | The 12 scenes and their library of buildings, plants and props |
| `font.js` | Lettering for signs and nameplates |
| `lib/` | three.js and the Barlow fonts |

Code comments are in Spanish.

Third-party licenses are in [lib/THIRD_PARTY_LICENSES.txt](lib/THIRD_PARTY_LICENSES.txt). Diecast Diorama Maker isn't affiliated with any car or diecast brand.
