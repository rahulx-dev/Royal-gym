# Royal Gym — iOS Mobile App Design & Engineering Guidelines

This project is a **native mobile app** for **Royal Gym**, engineered to look and feel like an **ultra-premium, flagship iOS application** in a **crisp, clean Light Theme** (Apple Health & Apple Store HIG + Emil Kowalski Design & Motion Standards).

---

## 1. Core Visual Aesthetic: "Boutique Luxury iOS Light Mode"
- **Inspiration**: Equinox, Apple Health, Alo Moves, high-end wellness clubs.
- **Color Palette**:
  - Primary Background: Crisp Porcelain White (`#FFFFFF`) & System Gray 6 Light (`#F2F2F7` / `#F8F9FA`)
  - Elevated Card Surfaces: Pure White (`#FFFFFF`) with soft, layered ambient shadows (`shadowColor: '#000', shadowOpacity: 0.04, shadowRadius: 18`)
  - Text Hierarchy: Deep Obsidian Charcoal (`#111827` / `#1C1C1E`) for titles; Muted Slate (`#6B7280` / `#8E8E93`) for secondary labels
  - Accent Tone: Warm Champagne Gold / Antique Bronze (`#C5A059` / `#B38A38`) for VIP royal highlights
  - Functional Accents: Energetic Emerald (`#10B981` / `#059669`) for readiness/active metrics
- **Borders & Dividers**:
  - Hairline Apple dividers: `1px solid rgba(0, 0, 0, 0.05)` or `SystemGray5 (#E5E5EA)`.
  - Zero harsh dark borders.
- **Frosted Translucency**:
  - iOS Light Frosted Glass (`BlurView intensity={80} tint="light"`) for the floating tab bar and floating navigation headers.
- **Typography**:
  - San Francisco style high-contrast typography.
  - Large titles (`fontWeight: '800'`, tracking `-0.5px`) with uppercase micro-labels (`letterSpacing: 1.5px`, `fontSize: 11px`, `fontWeight: '600'`).

---

## 2. iOS Fluid Interaction & Motion (Emil Kowalski + Apple HIG)
1. **Spring Physics Over Easing**:
   - Touch interactions, drawer sheets, and cards use springs (`damping: 24`, `stiffness: 280`), not linear curves.
2. **Sub-300ms Rule**:
   - All UI transitions complete under 300ms (typically 180ms–240ms). Fast, snappy, responsive.
3. **Tactile Haptic Feedback**:
   - Use `expo-haptics` on all primary user actions:
     - Button taps & tab switching: `Haptics.selectionAsync()`
     - Milestone / timer completion: `Haptics.notificationAsync(Success)`
     - Card press: `scale: 0.97` instant response on touch down.
4. **Bottom Sheets & Modals**:
   - iOS sheet presentation: Rounded top corners (`borderTopLeftRadius: 28`), subtle drag indicator handle, backdrop blur, swipe-down to dismiss.
5. **Floating Frosted Tab Bar**:
   - Glassmorphic light bottom navigation with native `BlurView`, subtle icon animations, and haptic feedback.

---

## 3. Tech Stack Architecture
- **Framework**: React Native + Expo (Expo Router v3/v4)
- **Styling**: NativeWind (Tailwind CSS for React Native) or StyleSheet with strict design tokens
- **Animations**: React Native Reanimated (worklets on the UI thread for 60/120 FPS) & Gesture Handler
- **Sensory Polish**: `expo-haptics`, `expo-blur`, `expo-linear-gradient`
- **Icons**: Lucide Icons or Ionicons curated to match Apple SF Symbols

---

## 4. Key App Modules
1. **VIP Member Pass & Hub (Home)**: Real-time gym crowd meter, dynamic QR access pass, upcoming booked classes, daily fitness readiness score.
2. **Workouts & Tracker**: Precision rep counter with haptics, timer sheet, split routines.
3. **Masterclasses & Trainers**: Royal trainer bios, 1-tap booking bottom sheet, class filter chips.
4. **Royal Club & Perks**: Digital VIP card with warm golden gradient shimmer, spa & nutrition cafe orders, personal locker info.
5. **Activity & Profile**: Biometrics ring stats, membership renewal, gym visit history.
