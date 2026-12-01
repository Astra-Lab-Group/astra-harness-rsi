# The desktop surface

A single ESM file for the Hermes Desktop plugin SDK. Drop the folder in
`$HERMES_HOME/desktop-plugins/rsi/` and the app loads it without a build step.

It contributes a status-bar chip and a review pane. Both read the plugin's own
backend namespace (`/api/plugins/rsi`); nothing in the window decides whether a
report is actionable, because the backend already applied the thresholds and two
judgements would eventually disagree.
