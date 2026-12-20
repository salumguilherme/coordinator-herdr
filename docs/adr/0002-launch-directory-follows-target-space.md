# Launch directory follows the target space

New Agent targets the focused local space by default, including spaces beyond the first eight. At menu opening, capture the focused local space, terminal and working directory. Launching into that space uses the captured working directory when available, with the space's configured folder as fallback. Selecting another space uses its configured folder because an arbitrary terminal's current working directory cannot reliably represent the destination.

A remote focus or a vanished selection requires an explicit local space selection before launching. A launch that requires a parent must validate that the parent terminal exists and fail clearly if it does not. A root agent may be launched intentionally.
