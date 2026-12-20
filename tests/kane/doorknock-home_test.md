---
mode: testing
max_steps: 50
timeout: 240
target: chrome
chrome_profile: .kane/chrome-profile
headless: true
---

# Session: doorknock-home

## Step 1
Go to https://doorknock-b3xki.sprites.app and verify the meeting workspace renders as the default surface: the 'Meeting desk' heading, a '+ New meeting' button, and a note that the work is saved in this browser profile only. No research form is visible yet.

## Step 2
Click the 'Research' action (button labelled Research) and verify the research desk opens: the meeting request form with subject, meeting time, meeting type and notes fields, and the Knock button are all visible. Then click 'Back to meeting desk' and verify the workspace returns.
