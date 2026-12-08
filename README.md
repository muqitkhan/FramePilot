# FramePilot

A remote-first movie and TV viewer for LG webOS. FramePilot runs on the TV after installation. It uses TMDB for browsing and search, and Vidy for playback attempts.

**Preview:** [Download 0.4.6 IPK](packages/com.muqit.tvdiagnostic_0.4.6_all.ipk) · **Tested on:** LG 50UQ7570PUJ

![FramePilot Home on the LG TV](docs/screenshots/home.jpg)

[Browse by Provider](docs/screenshots/provider-row.jpg) · [Netflix listings](docs/screenshots/provider.jpg) · [Search](docs/screenshots/search.jpg) · [Movie details](docs/screenshots/movie.jpg) · [Episodes](docs/screenshots/episodes.jpg)

## Install

Enable Developer Mode on your LG and pair the TV with the [webOS TV CLI](https://webostv.developer.lge.com/develop/getting-started/developer-mode-app). With the TV registered as `tv`, run from the repository root:

```sh
ares-device --system-info --device tv
ares-install --device tv packages/com.muqit.tvdiagnostic_0.4.6_all.ipk
ares-launch --device tv com.muqit.tvdiagnostic
```

In FramePilot **Settings**, enter and save your [TMDB API Read Access Token](https://www.themoviedb.org/settings/api). The token is stored on the TV and is not bundled.

<details>
<summary>Paste the token from a Mac</summary>

Open Settings on the TV, copy the token on the Mac, and run `ares-inspect --device tv --app com.muqit.tvdiagnostic`. In a second terminal, run `node scripts/paste-tmdb-token.cjs 'APPLICATION_DEBUGGING_URL' --save` with the localhost URL printed by the inspector. The helper does not print the token.

</details>

## Use

- **Search:** Type a few characters to see results.
- **Browse by Provider:** Shows US subscription availability. An available listing does not guarantee a playable stream.
- **Continue Watching:** Resumes from the last position reported by the player. If Vidy restarts near the beginning during playback, FramePilot can offer to resume from the prior verified position.
- **Video fit:** The player uses the full TV viewport. Aspect-preserving video can have black bars.
- **Back:** Returns a browsing tab to Home. From Home, it opens the exit prompt.

## License

FramePilot’s original code and documentation are [MIT licensed](LICENSE). See [third-party credits](NOTICE.md).

This product uses the TMDB API but is not endorsed or certified by TMDB. US availability data is provided by TMDB.
