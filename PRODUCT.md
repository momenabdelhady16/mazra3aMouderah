# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The farm manager is the preliminary primary user. This role is not yet final.

## Product Purpose

An Arabic inventory tool for managing stock at «مزرعة المديرة». It is intended to organize farm supplies and record item details, quantities, units, and cost in Egyptian pounds. The specific success measure and daily workflow remain undecided.

## Positioning

Not established yet.

## Operating Context

The current interface is Arabic and right-to-left. It presents six inventory categories: seeds, seedlings, equipment, irrigation supplies, pesticides, and fertilizers.

## Capabilities and Constraints

- Firebase Authentication gates the inventory dashboard. The dashboard reads Firestore documents from `inventoryItems`, scoped to the signed-in user's `ownerUid`.
- Category counts are derived from the loaded inventory documents. Search filters category names in Arabic and English.
- The add-item form writes item name, category ID, type, quantity, unit, and cost to Firestore, then refreshes the category counts.
- The current interface has no full inventory-item table or export flow. Category-specific unit rules are still provisional.
- Still undecided: additional user roles and access, final unit rules, the daily workflow, and the measure of product success.

## Brand Commitments

- Product name shown in the app: «مخزن مزرعة المديرة».
- Arabic language, right-to-left interface, and Egyptian pounds for cost entry.

## Evidence on Hand

- The project contains a runnable React/Vite application with Firebase Authentication and Firestore integration.
- No customer evidence, approved unit rules, or confirmed product success measure are present in the reviewed project.
