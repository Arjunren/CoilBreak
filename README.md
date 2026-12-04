# Coilbreak

Coilbreak is a landscape Android prototype of a 3D arena fighter. Six original coil-powered robots trade extendable punches in Relay Deck and Foundry Loop. The game uses procedural low-poly models and synthesized sound effects, with no downloaded assets or online services.

## Build the APK on Windows

Install JDK 17 and these Android SDK packages through Android Studio's SDK Manager or [sdkmanager](https://developer.android.com/tools/sdkmanager).

- Android SDK Platform 35
- Android SDK Build-Tools 35.0.0
- Android SDK Platform-Tools for ADB
- Android Emulator and an Android 14 or later system image for virtual-device testing

Open PowerShell in the project folder and pass your Android SDK and JDK paths. You can omit them if your environment already supplies the paths through ANDROID_SDK_ROOT or ANDROID_HOME and JAVA_HOME.

In Visual Studio 2022, use **File → Open → Folder** to browse the source and run the same build command from its terminal. The APK uses the Java Android host and the JavaScript/WebGL game.

```powershell
pwsh -File .\tools\build-apk.ps1 -AndroidSdk 'C:\path\to\Android\Sdk' -Jdk 'C:\path\to\jdk-17'
```

The script compiles, packages, aligns, signs, and verifies **build/coilbreak-debug.apk**. It creates a local debug key in the build directory. The APK supports Android 7.0 and later with a WebView that supports WebGL and the JavaScript used by the game. Android 14 or later is the recommended baseline for this prototype.

## Run on an Android emulator

1. In Android Studio Device Manager, create a phone AVD with Android 14 or later and start it with Hardware or Automatic graphics. Version 0.2 was verified with hardware graphics. The Windows test AVD exited during input tests with its software graphics backend.
2. Install and launch the APK. Run these commands from the project folder with the SDK's platform-tools directory on PATH.

   ```powershell
   adb devices -l
   adb install -r .\build\coilbreak-debug.apk
   adb shell am start -n com.coilbreak.game/.MainActivity
   ```

3. Choose **Single player**, leave the format on **1v1**, select **Easy**, and tap **Fight**. Use the joystick to close the gap and hold either punch button for repeated punches. Switch between offense and guard as the bot attacks.
4. For multiplayer, create and launch a second AVD, install the APK on both using `adb -s <serial> install -r .\build\coilbreak-debug.apk`, and follow the Wi-Fi test below. Emulator 36.5 and later provides a shared virtual Wi-Fi network. Use the host Wi-Fi IPv4 from `adb -s <host-serial> shell ip addr show wlan0` for manual joining. [Android emulator networking](https://developer.android.com/studio/run/emulator-networking-interconnect)

For keyboard testing, use WASD or arrows to move, J/K for punches, L for guard, Shift for dash, Space for jump, I for special, Tab to switch targets, and Escape for the match menu. On phones, hold the movement stick while tapping or holding any action button. Hold Guard to take zero damage from punches and specials, even from behind. The small meters on the action buttons show punch and dash recovery. The special becomes available at 100%, and the target button appears in team fights.

Select a fighter in Single player, Training, or the room lobby to see its 3D preview. Drag the preview to turn the fighter around. Pressing Fight or Start match shows both lineups, with player and bot labels, before the opening round. The room host controls when that countdown ends.

In **Settings**, choose which side holds the action buttons, a control size, and a fixed or floating movement stick. To use the floating stick, touch the lower side of the screen where the stick is displayed, then drag. Returning to the center of the stick or lifting your thumb lets the movement direction realign with the camera after a target switch.

## Test on real Android phones

Install the same APK on each phone using ADB or the device's package installer. Connect the phones to the same Wi-Fi network. The Wi-Fi network can be disconnected from the internet. Keep the app in the foreground on all phones during the lobby and match.

| Check | Steps and expected result |
| --- | --- |
| Discovery and manual join | On phone A choose **Local multiplayer → Create room**. On B choose **Join room**, tap A's entry, and confirm both phones show the same lobby. Leave and repeat via **Join by IP** using A's Wi-Fi IPv4 shown in the lobby. The app uses UDP 43822 for discovery and TCP 43821 for gameplay. If a guest network isolates devices, use a Wi-Fi network that allows client-to-client traffic. |
| 1v1 | Pick Rivet on both phones. Ready up on B and start on A. The two Rivets have different team colors and player markers. Move and attack from both phones until the results screen. Compare round scores and winner on both devices. |
| 2v2 | Return to the lobby, choose **2v2**, enable **Fill empty slots with bots**, and use **Swap team** to put the humans on opposite teams. Ready up again and start. Confirm both teams have a human and a bot, attack through an ally with no friendly fire, and switch between the two opposing targets. Both opposing fighters must be knocked out to win early. |
| 3v1 | Choose **3v1** and use **Make solo** on your guest's row. Set **Solo health** to **2.25×** and keep the bots enabled. Ready up and play through the result. The solo fighter is Mint, the trio is Ember, and a solo Rivet starts with 243 HP. If a round times out, compare the percentage of team starting HP left. |
| Rematch and host exit | Ask for a rematch from the guest's results screen and select **Rematch** on the host. Open the host's match menu and select **Main menu**. The guest returns to the main menu and sees that the host left or the connection was lost. |
| Four humans | In 2v2 or 3v1 with four devices, disable **Fill empty slots with bots** and ready all guests. Confirm the host can start once all slots are occupied. Duplicate picks are allowed. |

## Roster

| Fighter | Role | Special |
| --- | --- | --- |
| Rivet | Balanced beginner | **Twin Relay** sends both coils together. |
| Zip | Fast striker | **Rapid Stitch** adds two quick follow-up punches. |
| Ballast | Heavy hitter | **Pile Driver** launches a high-impact piston fist. |
| Bastion | Defensive fighter | **Lockplate** reduces incoming damage and recovers some health. |
| Spindle | Long-range specialist | **Overreach** extends a coil across the arena. |
| Slip | Evasive counterpuncher | **Backbeat** dodges and throws a counter if struck during the window. |

Relay Deck has an open center. Foundry Loop puts two cover pylons between teams. Training offers stationary and moving dummies. The tutorial teaches movement, an extendable punch, and how to answer an incoming punch with a guard or an evasive move. Settings control sound volume, vibration, and impact effects. The impact switch also turns off camera shake.

## Match rules and source

A match runs for up to three rounds. The first team to take two rounds wins. A round ends early when every opposing fighter is knocked out. At the 55-second limit, each team's combined remaining HP is divided by its combined starting HP. Equal percentages draw the round. Equal round scores after the third round draw the match. Punches pass through teammates without doing damage.

- **engine.js** contains the fixed-step match rules, bots, projectiles, and hit detection. **room.js** handles formats, teams, ready state, and slot assignments.
- **view.js** renders and animates the arenas, fighters, and projectiles in WebGL. **controls.js** reads touch and keyboard input. **game.js** handles lobby screens, state presentation, and sound.
- **Lan.java** handles discovery and TCP messaging. Guests send input and the host runs the match simulation, decides damage and results, and sends snapshots twenty times per second. A disconnected guest is replaced by a bot until the match ends.

Run the simulation and room checks with Node.js.

```powershell
node .\tools\verify-match.cjs
```

## Verification

Version 0.3 was checked on a hardware-backed Android 14 emulator. Fighter previews, drag rotation, and the single-player versus screen were checked in the game. The Android host and a local test peer verified the multiplayer lineup, a zero-damage block, damage after guard was released, and an agreed final score. The simulation checks also cover guarding against Ballast's special and attacks from behind.

Version 0.2 was checked on a hardware-backed Android 14 emulator. Moving and punching with two simultaneous touches, releasing both controls, special charge, larger mirrored controls, the floating stick, the tutorial, and both training dummy behaviors passed. A full bot match finished, and the Android host and a local test peer agreed on damage and the final score in a full 1v1.

An Android 14 emulator completed a single-player bot match and the touch tutorial. Stationary and moving training dummies and the three saved settings were checked on the emulator.

Two Android 14 emulators on shared virtual Wi-Fi completed 1v1, 2v2, and 3v1 with matching scores on both screens. Both nearby-room discovery and manual IP joining worked. All formats used duplicate character picks, and both team formats used two humans plus two bots. Rematch and host departure worked in all three formats. The simulation checks also cover four human lobby slots, team targeting, friendly fire, timeout scoring, and each fighter's special.

Physical-phone testing remains open. The phone test matrix above covers the same flows on a real Wi-Fi network.

## License

CoilBreak is available under the [MIT License](LICENSE).
