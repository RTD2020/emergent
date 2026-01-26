# Soccer Analyst Pro - PRD

## Problem Statement
Build a soccer prediction web app that generates probability-based predictions for upcoming matches with market types (Over 1.5 Goals, FHG, Match Result, Double Chance), date selection, paywall after 3 predictions, ETH subscription payments (€25/week), and admin portal.

## User Personas
1. **Free Users**: Browse predictions, see 3 free picks per analysis
2. **Subscribed Users**: Full access to up to 25 predictions with detailed analysis
3. **Admin Users**: Configure ETH address, manage users and payments

## Core Requirements
- Date picker for fixture selection
- Market type multi-select
- Number of predictions selector (1-25)
- Analyst-style prediction cards with confidence scores
- Paywall enforcement (server-side)
- JWT + Google OAuth authentication
- ETH payment with CoinGecko price conversion
- Admin portal for settings

## What's Been Implemented (January 2026)

### Backend (FastAPI + MongoDB)
- ✅ User authentication (JWT + Google OAuth via Emergent Auth)
- ✅ Football-Data.org API integration for real fixtures
- ✅ Prediction engine with confidence scoring
- ✅ Subscription management with 7-day periods
- ✅ Invoice creation with EUR to ETH conversion (CoinGecko)
- ✅ Payment verification endpoint
- ✅ Admin routes (settings, users, invoices, subscriptions)
- ✅ Auto-seeded admin user (admin@socceranalyst.pro / admin123)

### Frontend (React + Tailwind + Shadcn)
- ✅ Dark sports betting theme (Barlow Condensed, JetBrains Mono fonts)
- ✅ Landing page with prediction controls
- ✅ Date picker, market checkboxes, predictions count selector
- ✅ Prediction cards with confidence scores and analysis
- ✅ Paywall overlay after 3 predictions
- ✅ Login/Register pages with Google OAuth
- ✅ Profile page with subscription status
- ✅ Payment page with ETH invoice flow
- ✅ Admin portal with 4 tabs (Settings, Users, Invoices, Subscriptions)

### APIs Integrated
- Football-Data.org (fixtures, team data)
- CoinGecko (ETH/EUR price)
- Emergent Auth (Google OAuth)

## Prioritized Backlog

### P0 (Critical - Done)
- [x] Core prediction engine
- [x] Authentication system
- [x] Paywall enforcement
- [x] Admin portal

### P1 (High Priority - Future)
- [ ] Infura integration for on-chain TX verification
- [ ] Email notifications for subscription expiry
- [ ] More sophisticated ML prediction model

### P2 (Nice to Have)
- [ ] Multiple subscription tiers
- [ ] Historical prediction accuracy tracking
- [ ] Social sharing of predictions
- [ ] Mobile-responsive improvements

## Next Tasks
1. Admin to configure real ETH receiving address
2. Integrate Infura API for on-chain TX verification
3. Add subscription renewal reminders
4. Improve prediction model with actual team stats
