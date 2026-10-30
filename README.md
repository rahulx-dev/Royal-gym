# Royal Gym — VIP Gym Management System

A native iOS & Android mobile application engineered for high-end boutique fitness clubs and gym owners. Built with React Native, Expo Router, and Apple Human Interface Guidelines (HIG) standards.

---

## 🔒 Proprietary Software Notice

**Copyright © 2024 Royal Gym. All Rights Reserved.**

This software is **proprietary and confidential**. 
- It is **NOT** open source software.
- Commercial redistribution, modification, sublicensing, or reverse-engineering without explicit written authorization from the owner is strictly prohibited.
- All rights, title, and interest in and to the source code, design assets, and brand trademarks remain solely with the owner.

---

## 🚀 Key Modules & Capabilities

- **VIP Member Pass & Operations Hub**: Real-time crowd meter, dynamic QR pass, daily readiness tracking, and fast search.
- **Precision Ledger & Payments**: Real-time payment recording (UPI/Cash), advance credit tracking, automatic recurring billing cycles, and atomic data persistence.
- **Absent Month Policy**: Instant freeze & resume of dues when members take a break without losing financial history.
- **Hardware-Backed Security**: Rate-limited PIN authentication with `SecureStore` cryptographic hashing and automatic lockout.
- **1-Tap WhatsApp Notifications**: Instant payment receipts, fee clearance messages, and overdue reminders formatted with regional templates.
- **Database Backup & Restore**: Full JSON database snapshot exports and disk-level atomic restore with zero ID/receipt collisions.

---

## 🛠 Tech Stack

- **Framework**: React Native 0.88 + Expo SDK 58 (Expo Router v4)
- **Security**: `expo-secure-store` (Hardware Keystore)
- **Sensory & Polish**: `expo-haptics`, `expo-blur`, `expo-linear-gradient`
- **State & Storage**: React Context + Versioned Database Persistence
- **Type Safety**: TypeScript 6.0 (`strict`)
