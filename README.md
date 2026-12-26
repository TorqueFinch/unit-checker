# Unit Checker

Type your worked homework line by line. Unit Checker finds the first line where the units go wrong and explains why. It never gives you the answer.

**Try it:** https://torquefinch.github.io/unit-checker/

## Example

```
m = 2 kg
v = 3 m/s
E : J
E = 0.5*m*v
```

> **Look at line 4.** The two sides don't match. "E" is an energy or torque (m²·kg/s²), but "0.5*m*v" is a momentum (m·kg/s).

The hint is behind a button. It says what kind of factor is missing (here, a speed), and leaves the fix to you.

## What it catches

- Two sides of an equation with different units
- Adding or subtracting unlike units
- Units left inside `sin`, `exp`, `ln` or an exponent
- A likely missed conversion, such as mm to m or kPa to MPa

## What it can't tell you

Matching units don't prove an answer is right. A wrong formula or a missing ½ can still have the right units. If a line above gave a symbol the wrong units, the mistake may only show up on a later line, so the page lists how it read every line.

It does not solve equations, draw free-body diagrams, or read photos. Temperatures in °C and °F are checked for units only, not for size. It reads `lb` as a force and `lbm` as a mass.

## How it works

Every unit is stored as a size plus seven powers, one for each SI base unit. A newton is 1 × kg¹·m¹·s⁻². Multiplying adds the powers, dividing subtracts them, and adding or comparing needs them to be the same. The page reads your lines from top to bottom, remembers the units of each symbol, and stops at the first unit mistake. Lines it can't read are listed, and it carries on past them. A line such as `# Problem 2` or `---` starts fresh.

- `src/units.js`: the unit table
- `src/parser.js`: reads one side of an equation
- `src/checker.js`: walks through the lines
- `src/app.js`: the page

There are no libraries, no server and no AI calls when you use it. Your work stays in your browser.

## Run it yourself

The page needs a small local web server, because browsers block modules opened straight from a file:

```
npx http-server .
```

Run the tests with Node 22 or newer:

```
npm test
```

## AI disclosure

The code, tests and text were written with Claude (Anthropic's AI) under a person's direction. The app itself does not use AI.

## Related work

Dimensional analysis is a standard method, and other checkers exist, including [unitgate](https://github.com/kyal102/unitgate) and [dimensional-analysis-checker](https://github.com/lyakhovpro-pixel/dimensional-analysis-checker). No code was taken from them. This one is aimed at checking a student's own steps in order and explaining the first problem.

## License

MIT
