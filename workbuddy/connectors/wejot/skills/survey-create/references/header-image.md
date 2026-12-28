# Header image selection and consistency

The plugin does not expose a header-image generation tool in this first version. Never claim to generate an image or call a non-existent header-image tool. Use an existing cover, a preset scene URL below, or an image URL supplied by the user.

The header image is optional submission metadata rather than a member of the four-artifact ZIP. The host may keep that value in any suitable draft state; this skill does not prescribe a fixed local file path.

## Preset scene URLs

Choose the scene that best matches the survey topic. If none is a strong fit, use `general`.

| Scene | Preset URL |
| --- | --- |
| `game` | `https://wejot-pro.oss-cn-shenzhen.aliyuncs.com/picture/cover-game.png` |
| `office` | `https://wejot-pro.oss-cn-shenzhen.aliyuncs.com/picture/cover-office.png` |
| `family` | `https://wejot-pro.oss-cn-shenzhen.aliyuncs.com/picture/cover-family.png` |
| `education` | `https://wejot-pro.oss-cn-shenzhen.aliyuncs.com/picture/cover-education.png` |
| `health` | `https://wejot-pro.oss-cn-shenzhen.aliyuncs.com/picture/cover-health.png` |
| `food` | `https://wejot-pro.oss-cn-shenzhen.aliyuncs.com/picture/cover-food.png` |
| `event` | `https://wejot-pro.oss-cn-shenzhen.aliyuncs.com/picture/cover-event.png` |
| `market_research` | `https://wejot-pro.oss-cn-shenzhen.aliyuncs.com/picture/cover-market.png` |
| `psychology` | `https://wejot-pro.oss-cn-shenzhen.aliyuncs.com/picture/cover-psychology.png` |
| `general` | `https://wejot-pro.oss-cn-shenzhen.aliyuncs.com/picture/cover-general.png` |

These URLs mirror the Python header-image tool and are the only preset URLs for the plugin. Do not invent additional preset URLs. The bundled template's `cover-default.png` is only a template placeholder; for a new survey, replace it with the selected preset URL unless the user explicitly asks for no cover image.

## Where to replace the header image

1. In the target survey's `survey-unified-generate.html`, find the visible cover element:
   ```html
   <img class="header-img" src="..." alt="封面"/>
   ```
   Replace its `src` with the chosen preset URL or the user-provided image URL.
2. Pass the same URL as `header_image` to `submitSurveyArtifacts`. The image is submitted separately from the four-artifact ZIP. Do not add the image to the ZIP and do not rely on a fixed `header_image.txt`; any local URL note is only draft convenience.
3. Keep the HTML `.header-img` `src` and the submitted `header_image` value identical.

## Selection and interaction rules

- For a new survey with no existing cover, use a preset scene URL (or the user's supplied image URL) and make the HTML replacement before validation and submission.
- When reporting the generated survey result to the user, tell them the current cover uses a preset scene and that they can provide their own image URL to replace it later. Do not describe the preset as an AI-generated image.
- For an existing survey, preserve the current cover during unrelated edits unless the user requests a replacement.
- If the user supplies an image URL, use it as the URL they provided; do not rewrite or invent a different URL. If the service rejects it, report the returned error.
- A header-only change still requires explicit user approval and the normal version-aware submission lifecycle, but it does not require regenerating every question artifact.
- If the user explicitly requests no header image, follow that request instead of forcing a preset.
