---
title: "2638 Proper Snacks – Brief for Truss Design Check Tool"
subtitle: "Ref 2638-asc-br-261121 · Draft for internal use · 21 November 2026"
---

# Purpose

This brief sets out what a software tool needs in order to check the existing roof trusses at Proper Snacks, Nuneaton, for the new suspended ceiling, access walkways and services, with and without the proposed strengthening. It pulls together the current scheme from the job folder and flags the errors and gaps found while doing so (Section 6).

**Sources reviewed:** Ascenditur reports 2638-asc-rp-260509, -260722 and -261025; drawing 2638-ASC-ZZ-ZZ-DR-S-201 P01–P03; design statement; tracker "Current State" (19 Jun 2026); LOADING.xlsx and W2&3-Loadings.xlsx; loading plan sketches (15 and 22 Jul 2026); PRP drawings 83201-301 to 307 and mark-up; Tekla models in 04 Models (read for section names only).

---

# 1. Truss elevation and 2D node coordinates

## 1.1 Basis

There is no dimensioned truss setting-out in the folder. The geometry below was **scaled from the vector data of DR-S-201 P03 (1:75 at A1)** and checked by overlaying it back onto the drawing. The panel lengths come out at 6'-0" (1,828.8 mm) with 8'-9" (2,667 mm) end panels, which fits a mid-1970s imperial truss, so those values have been used. Expect about ±30 mm accuracy. The point-cloud scan received on 2 Nov 2026 (NuneatonScan) should be used to confirm the geometry before final calcs.

| Item | Value |
|---|---|
| Truss type | Duo-pitch Pratt truss with sub-divided K panels either side of the apex, symmetric |
| Clear span (inside faces of SC01 columns) | 52,883 mm (scaled 52,872 mm) |
| Column centres | about 53,400 mm (SC01 533x210x82 UB, 533 mm deep in plane) |
| Panels each half | 1 end panel @ 2,667 + 13 panels @ 1,828.8 mm |
| Top chord pitch | 5.0° (scaled 5.03°) |
| Top of top chord at support / apex | 11.825 m / 14.151 m (scaled); drawing level TR10 = 14.220 m |
| Top of bottom chord | 10.000 m ("ROOF 10.000 m" on DR-S-201) |
| Truss spacing | 5,977 to 5,997 mm (PRP 302); 6.0 m used below |
| Purlins | 202Z27 Z purlins at about 1,675 mm on slope (PRP 302), 33 No. per truss. They do **not** sit at the 1,829 mm panel points |

**Origin and axes:** X is horizontal from the inside face of the left-hand SC01 column (truss end). Y is vertical above column base level 0.000. The right half mirrors the left: X′ = 52,883 − X, and primed nodes (T3′ etc.) are the mirror of T3.

**Analysis lines (centroidal):**

- Top chord: 54 mm below top of steel. This is the centroid of the 191x229x37 tee, flange up.
- Bottom chord: Y = 9,800 mm. The bottom chord is a tee with the flange down and the stem tip at 10.000. Its centroid sits 175 mm below the stem tip for SB02 and 202 mm below for SB01, so 9,800 is the average. The 27 mm step at the splice is ignored.
- Webs: on the line between the chord nodes. Joint eccentricities are ignored at this stage; see Section 5.

![Typical truss, analysis line diagram with node numbers](2638 Truss Elevation.png)

## 1.2 Node coordinates (left half and apex)

| Node | X (mm) | Y (mm) | Node | X (mm) | Y (mm) |
|---|---|---|---|---|---|
| T0 | 0 | 11,771 | B0 | 0 | 9,800 |
| T1 | 2,667 | 12,006 | B1 | 2,667 | 9,800 |
| T2 | 4,496 | 12,166 | B2 | 4,496 | 9,800 |
| T3 | 6,325 | 12,327 | B3 | 6,325 | 9,800 |
| T4 | 8,153 | 12,488 | B4 | 8,153 | 9,800 |
| T5 | 9,982 | 12,649 | B5 | 9,982 | 9,800 |
| T6 | 11,811 | 12,810 | B6 | 11,811 | 9,800 |
| T7 | 13,640 | 12,971 | B7 | 13,640 | 9,800 |
| T8 | 15,469 | 13,132 | B8 | 15,469 | 9,800 |
| T9 | 17,297 | 13,293 | B9 | 17,297 | 9,800 |
| T10 | 19,126 | 13,453 | B10 | 19,126 | 9,800 |
| T11 | 20,955 | 13,614 | B11 | 20,955 | 9,800 |
| T12 | 22,784 | 13,775 | B12 | 22,784 | 9,800 |
| T13 | 24,613 | 13,936 | B13 | 24,613 | 9,800 |
| T14 (apex) | 26,441 | 14,097 | B14 (midspan) | 26,441 | 9,800 |
| M11 | 20,955 | 11,788 | | | |
| M13 | 24,613 | 11,948 | | | |

M11 and M13 are the mid-height K nodes on verticals 11 and 13. In total there are 62 nodes and 119 truss members, plus 2 optional column stubs. The full node and member lists are in **03 Calculations/2638 Truss Geometry - Nodes.csv** and **- Members.csv**, ready to import into the tool.

## 1.3 Member topology and sections (DR-S-201 P03 schedule)

| Group | Connectivity (left half; right half mirrors) | Existing section |
|---|---|---|
| Top chord | T0–T1–…–T14 | SB02 191x229x37 tee, flange up |
| Bottom chord | B0–…–B14 | SB02 191x229x37 tee from the support to a splice at X = 12,698, then SB01 210x267x51 tee across the middle. The splice falls mid-panel between B6 and B7 |
| End diagonal | T0–B1 | SB08 60x60x6 RSA |
| Diagonals | Ti–B(i+1), i = 1–3 / 4–6 / 7–9 | SB08 60x60x6 / SB06 90x90x6 / SB07 80x60x7 RSA |
| Verticals 1–4 | Ti–Bi | 2No. SB08 (2No. 60x60x6 RSA) |
| Verticals 5–6 | Ti–Bi | SB03 100x100x8 RSA |
| Verticals 7–14 | Ti–Bi (11 and 13 split at M11, M13) | SB05 90x90x7 RSA |
| K diagonals | T10–M11; T12–M11–B10; T12–M13; T14–M13–B12 | SB04 100x65x7 RSA |
| Supports | SC01 533x210x82 UB columns, connected to both chords | Gable line A also has SC02 254x146x31 UB posts at about 5.35 m centres under the bottom chord. Internal trusses (GL B–I) have none |

**Strengthening on DR-S-201 P03:**

- **Detail 1:** the full top chord gets 2No. 90x90x7 RSA bolted either side with M16 bolts at 300 mm centres and packers, plus 20x20x4 RSA struts to every other purlin.
- **Detail 2:** the left-hand diagonal T7–B8 (SB07) gets an additional RSA.
- **Detail 3:** shown on the right-hand bottom chord from about B3′ to the support.

---

# 2. Loads per truss as line loads

Line load = area load × truss spacing (6.0 m; use 3.0 m plus the gable wall for GL A). Truss self-weight is generated by the tool. All values are characteristic.

## 2.1 Top chord (roof)

The tool should apply these as point loads at the actual purlin positions (P = w × 1.668 m plan spacing), not as nodal loads. This matters because purlin bending is what fails the top chord.

| Load | kN/m² | Line load kN/m | Per purlin kN | Source / status |
|---|---|---|---|---|
| G – fibre-cement sheeting | 0.05 | 0.30 | 0.50 | July report. Loading plan says boarding 0.10 (0.60 kN/m) |
| G – purlins | 0.03 | 0.18 | 0.30 | W2&3 sheet (in Tekla) |
| Q – snow (reduced) | 0.50 | 3.00 | 5.00 | Reports; basis not recorded |
| Q – roof imposed, Category H (alternative to snow, not combined) | 0.60 | 3.60 | 6.00 | EN 1991-1-1 UK NA, roof < 30°; **not yet considered** |
| W – wind uplift / pressure | TBC | TBC | – | EN 1991-1-4; **not yet considered** |

## 2.2 Bottom chord (ceiling level)

| Load | kN/m² | Line load kN/m | Source / status |
|---|---|---|---|
| G – composite ceiling panels | 0.20 | 1.20 | July report (sketches say 0.15 → 0.90) |
| G – services (nominal) | 0.10 | 0.60 | July report (sketches say 0.25 → 1.50) |
| G – access walkway structure | 0.15 | 0.90 | July report (sketches/LOADING.xlsx say 0.60 → 3.60 over the walkway) |
| G – pipework (WH1) | 0.025 | 0.15 | May report |
| **G total (July basis)** | **0.45** | **2.70** | |
| Q – access, smeared | 0.60 | 3.60 | July report |
| Q – walkway, local | 3.0 | 3.0 × walkway width per truss | Sketches / LOADING.xlsx; width and layout to confirm (avoid midspan, see grid C note) |
| G – temporary works, State 1 | 0.50 | 3.00 | Tracker 19 Jun; level and position to confirm |

**Point loads where services cross a truss (G, assuming mains run perpendicular to the trusses at 6.0 m):**

- Ductwork, 1.3–1.4 m radius: 1.5 kN/m → 9.0 kN
- Ductwork, 0.5 m radius: 1.0 kN/m → 6.0 kN
- Sprinkler mains, 40 / 100 / 150 / 200 mm: 0.06 / 0.23 / 0.38 / 0.67 kN/m → 0.36 / 1.4 / 2.3 / 4.0 kN
- AHU: 1.87 kN/m line (LOADING.xlsx), applied at its actual location
- LOADING.xlsx node loads (56 nodes, peak 22.5 kN live at node 8) can be imported once the node references are mapped to this truss numbering.

## 2.3 Combinations (EN 1990 + UK NA)

Use the UK NA ULS partial factors (STR, Set B, the less favourable of Expressions 6.10a and 6.10b):

| Factor | Value |
|---|---|
| γG,sup | 1.35 |
| ξ | 0.925 |
| γG,inf | 1.0 |
| γQ | 1.5 |
| ψ0, snow | 0.5 |
| ψ0, access | 0.7 (assumed until its category is fixed) |

Worked line loads (July basis, excluding self-weight and point loads). These also serve as a tool test case:

| Combination | Top chord kN/m | Bottom chord kN/m | Total kN/m |
|---|---|---|---|
| 6.10a: 1.35G + 1.5ψ0Q | 2.90 | 7.43 | 10.33 |
| 6.10b, access leading: 1.25G + 1.5Qa + 1.5×0.5S | 2.85 | 8.77 | 11.62 |
| 6.10b, snow leading: 1.25G + 1.5S + 1.5×0.7Qa | 5.10 | 7.15 | **12.25** |
| Uplift: 1.0G + 1.5W (minimum ceiling G during works) | 0.48 − 1.5w | ≥ 0 | reversal check |
| SLS characteristic: G + Q | 3.48 | 6.30 | 9.78 |

**Hand check for the tool:** at 12.25 kN/m over 52.9 m, M = wL²/8 ≈ 4,280 kNm. With about 4.3 m between centroids at midspan, the chord force is about 1,000 kN.

---

# 3. Design standards

The reports name only EN 1993-1-1. The three codes to apply are:

| # | Standard | Parts used | UK National Annex points |
|---|---|---|---|
| 1 | **BS EN 1990** Basis of structural design | Combinations, ψ factors, SLS | Table NA.A1.2(B): 6.10a/b, ξ = 0.925. ψ factors per Table NA.A1.1. Consequence class CC2 |
| 2 | **BS EN 1991** Actions | -1-1 self-weight and imposed (incl. Category H roofs); -1-3 snow; -1-4 wind; -1-6 actions during execution (State 1) | Snow: sk from the NA map and altitude, μ1 = 0.8 at 5°, accidental drift where there are abutments. Wind: vb,map for Nuneaton, orography, roof pressure coefficients for uplift |
| 3 | **BS EN 1993** Steel | -1-1 members; -1-5 Class 4 effective section (tee stems); -1-8 joints, bolts and welds | γM0 = γM1 = 1.0; γM2 = 1.10 for net section (1-1 NA) and 1.25 for bolts and welds (1-8 NA) |

Notes:

- These are the first-generation Eurocodes with UK NAs. Second-generation EN 1993-1-1:2022 is published but has no UK NA in force for this work, so stay on first generation and state this in the calcs.
- BS 449 is mentioned in the design statement as an alternative. Do not mix codes.
- SCI P138 (*Appraisal of existing iron and steel structures*) is the supporting guidance for existing-steel strength and assessment.

---

# 4. Materials

| Element | Material | Design values | Note |
|---|---|---|---|
| Existing steel (mid-1970s) | BS 4360 Grade 43A assumed, equivalent to S275 | fy = 275 N/mm² (t ≤ 16), 265 (t ≤ 40); fu = 430 | DR-S-201 says assume **S235** until proven. Reports use S275. The tool should take fy as an input and the job needs a decision; coupons or mill certs would justify S275 |
| New steel | S355 to BS EN 10025-2 | fy = 355, fu = 470 (t ≤ 16) | DR-S-201 note 6 |
| Bolts | M16 grade 8.8, non-preloaded, Category A | fub = 800, fyb = 640; 18 mm holes | Packers: apply EN 1993-1-8 βp |
| Welds (if Option 1 used) | Electrodes to BS EN ISO 2560-A, strength ≥ parent | Fillet welds per EN 1993-1-8 §4.5 | Weldability of 1970s steel (CEV) must be confirmed first. Hot works under an asbestos roof is a fire and H&S issue |
| Elastic constants | Steel | E = 210 GPa, G = 81 GPa, ν = 0.3, ρ = 78.5 kN/m³ | |
| Corrosion | Existing | Allow a section loss input per member | PRP reported surface corrosion |

**Sections the tool library must hold:**

- Cut tees: 191x229x37 (from 457x191x74 UB) and 210x267x51 (from 533x210x101 UB)
- RSA: 60x60x6, 80x60x7, 90x90x6, 90x90x7, 100x65x7, 100x100x8
- Compound sections: 2No. 60x60x6; tee + 2No. 90x90x7
- Columns: 533x210x82 UB, 254x146x31 UB

---

# 5. What the tool needs (proposed item 5)

## 5.1 Analysis

- A 2D linear-elastic frame. Chords are continuous through the nodes. Web members are pinned at both ends; with the option to fix them for comparison.
- Supports, in two variants: (a) pin and roller at B0/B0′ for a simply supported truss; (b) a frame with the SC01 columns, the 1,971 mm column stubs T0–B0, fixed or pinned bases, and lateral restraint at the wall as found on site.
- GL A gable variant: add SC02 posts at about 5.35 m centres.
- Purlin loads at their actual positions, so top chord bending between nodes is captured.
- Optional second-order (P-Δ) check and joint eccentricity offsets.
- **Staged analysis (important):** the strengthening goes on while the truss already carries its permanent load. Stage 1 is the existing section under G (plus temporary works). Stage 2 is the strengthened composite section under the additional load. Stresses are summed, unless the truss is propped or unloaded first. This is the "State 1 / State 2" in the tracker; State 2 has not yet been done.

## 5.2 Restraint and effective lengths (inputs per member)

| Member | In plane | Out of plane |
|---|---|---|
| Top chord | Node spacing, 1,836 mm on slope | Purlin spacing, 1,675 mm, only if the purlins tie into roof bracing. Otherwise the distance between braced points, which needs a site check |
| Bottom chord under uplift (compression) | Node spacing | Between ceiling ties or bracing. Probably long, so must be confirmed |
| Single-angle webs | – | EN 1993-1-1 Annex BB.1.2 effective slenderness; account for one-bolt or one-weld end connections |
| Compound members | – | Built-up rules, EN 1993-1-1 §6.4 |

## 5.3 Checks per member (EN 1993-1-1 unless noted)

1. Section classification (Table 5.2). Tee stems are outstands and are Class 4 when in compression. Use effective properties to EN 1993-1-5 §4.4, including the shift in neutral axis eN.
2. Tension (§6.2.3), including net area at bolt holes and angles connected by one leg (EN 1993-1-8 §3.10.3).
3. Compression (§6.2.4), bending (§6.2.5), shear (§6.2.6), and combined (§6.2.9 / Eq 6.44 for Class 4).
4. Flexural buckling (§6.3.1) and torsional-flexural buckling of tees and angles (§6.3.1.4).
5. Lateral-torsional buckling of the top chord tee where hogging puts the stem in compression (§6.3.2).
6. Interaction of bending and axial (§6.3.3, Annex A or B).
7. Strengthened top chord as a composite tee plus 2 RSAs:
   - shear flow at the bolts, V·Q/I
   - bolt shear and bearing (EN 1993-1-8 Table 3.4)
   - local buckling of the angles between bolts using 0.6·p1 (Table 3.3)
   - built-up spacing ≤ 15·i_min (§6.4)
8. Joints: existing node connections (type unknown) and new bolted or welded details, including block tearing.
9. SLS: midspan deflection. Limits to agree; suggested span/250 total and span/360 variable at ceiling level.
10. Columns SC01: axial plus bending from frame action; buckling with and without wall restraint.

## 5.4 Outputs

- Utilisation table per member and load combination, with the governing check and clause
- Force diagrams
- Deflected shape
- Bolt forces and pitch
- A one-page summary per truss type
- Inputs and assumptions echoed in the output for the calc pack

## 5.5 Verification

- Reproduce the July Tekla result (top chord peak U.R. 2.1, bottom chord and webs passing) using the same sections and loads.
- Hand-check the midspan chord force (Section 2.3).
- Check one Class 4 tee by hand.

---

# 6. Review of the current scheme: mistakes, conflicts and gaps

**A. Likely errors**

1. **Wind has not been considered.** With a 0.05 kN/m² roof, uplift can reverse the forces so the bottom chord and diagonals go into compression. The single-truss Tekla file contains the flag "Wind model not initialized".
2. **The roof imposed load may govern over snow.** Under the UK NA, a Category H roof below 30° takes 0.6 kN/m², which exceeds the 0.50 reduced snow. The basis for the 0.50 snow figure is not recorded.
3. **W2&3-Loadings.xlsx double counts or misclassifies access.** It puts Access Platform 0.6 inside the suspended-ceiling total (1.23 kN/m², which reads as permanent) and then lists Access 0.6 again as imposed.
4. **LOADING.xlsx has unit and category errors.**
   - The AHU "dead" load is AHU length × 0.3 kN/m², which mixes units.
   - Ducts (1.5 kN/m) and the AHU (1.87 kN/m) are put in the live column when they are permanent.
   - Node refs 42–44 are duplicated.
5. **The bolt pitch of 300 mm on Detail 1 breaks EN 1993-1-8 Table 3.3** for compression members: the maximum is min(14t, 200) = 98 mm for t = 7. This only works if local buckling is checked using 0.6·p1. It also exceeds 15·i_min ≈ 265 mm, so the top chord cannot be treated as one integral built-up member.
6. **Weld Option 1 (P01) gaps are too large.** It uses 150 hit / 200 miss, but the gap in compression is limited to min(200, 12t) = 84 mm (§4.3.5). "Intermittent butt weld" also needs clarifying.
7. **The "equivalent UB" approach is not valid as a check.** Treating tee + 2No. 90x90x7 as a 254x146x43 UB (tracker) or 254x146x37 UB (design statement) ignores Class 4 behaviour, bolt slip, shear flow and locked-in dead-load stress.
8. **Tee size typo.** "191x226x37" (DR-S-201 details, PRP 304) is not a rolled tee; the schedule's 191x229x37 is. PRP 305 also shows 191x226x41.

**B. Conflicts to resolve**

9. Steel grade: S235 (drawing) vs S275 (reports).
10. Load values that differ between documents:

| Load | Documents A | Documents B |
|---|---|---|
| Services | 0.10 | 0.25 kN/m² |
| Ceiling panels | 0.20 | 0.15 kN/m² |
| Walkway | 0.15 G + 0.60 Q | 0.60 G + 3.0 Q kN/m² |
| Roof covering | 0.05 sheeting | 0.10 boarding |

11. Some Tekla sections are not in the DR-S-201 schedule. The single-truss model file references sections such as STB 178x203x30, 191x229x34, 191x229x45, RSA 90x90x10 and 80x80x8. Confirm which sections produced the reported U.R. values.
12. PRP member ref 6 (70x70x6 RSA) has no matching SB reference in the DR-S-201 schedule.

**C. Drawing issues (DR-S-201 P03)**

13. The elevation is GL A (the gable, with SC02 posts) but is noted to apply to all grid lines. The internal trusses span about 53 m clear with no posts, so they need their own elevation and are the critical case.
14. Detail 2 (one diagonal, left only) and Detail 3 (right-hand bottom chord only) are asymmetric on a symmetric truss. Check whether this is intentional. Detail 3 is also drawn as a top-chord section but tagged to the bottom chord.
15. Grid 1 is not on the SC01 column centreline, while grid 4 is. The grid dimensions total 53,021 mm, but the column centres scale at about 53,400 mm.
16. Level TR10 is 14.220 m, but the top of the top chord at the apex scales at about 14.15 m.

**D. Missing information**

17. Survey of member sizes, connection types and corrosion. The point cloud in 02 Incoming could cover the geometry.
18. Roof bracing and purlin restraint arrangement. This sets the top chord out-of-plane length.
19. Bottom chord lateral restraint, needed for the uplift case.
20. Walkway layout and width, and the routes of ducts, AHU and sprinkler mains relative to the trusses.
21. Load combinations, partial factors and deflection criteria in the calc pack.
22. State 2 check, temporary works sequence and method statement (whether the truss is unloaded during strengthening).
23. The May report's internal reference (260506) does not match its file name (260509).

---

*Ascenditur Structural & Civil Consultancy. Draft brief for internal tool development; not for construction.*
