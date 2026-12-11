---
version: alpha
name: Marca A (inventada para los tests)
description: "A near-black canvas with a single blue accent used only on the primary action."

colors:
  primary: "#3366ff"
  canvas: "#050507"
  surface-1: "#101114"

  surface-2: "#16181c"

typography:
  display:
    fontFamily: "Marca Display, sans-serif"
    fontSize: 72px
  body:
    fontFamily: Geist
    fontSize: 16px

rounded:
  sm: 4px
  md: 10px

spacing:
  section: 96px

components:
  card:
    rounded: "{rounded.sm}"

  button-primary:
    backgroundColor: "{colors.primary}"
    rounded: "{rounded.md}"
---

## Overview

**Key Characteristics:**
- Single accent (`{colors.primary}` #3366ff) on the primary action only.

### Don't

- Don't use pill buttons.
