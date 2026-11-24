# How to Fill the Prediction Form

**Premium Price Intelligence: a user guide to estimating a premium price**

This guide explains, step by step, how to use the **Price Prediction** page to get a price estimate. It covers what each part of the form means, the rules every field follows, how to read the result, and what to do when something goes wrong.

---

## Contents

1. [Before you start](#1-before-you-start)
2. [Open the Price Prediction page](#2-open-the-price-prediction-page)
3. [Step 1: Choose a model](#3-step-1-choose-a-model)
4. [Step 2: Fill in the feature values](#4-step-2-fill-in-the-feature-values)
5. [Step 3: Get the estimate](#5-step-3-get-the-estimate)
6. [How to read the result](#6-how-to-read-the-result)
7. [Worked example](#7-worked-example-illustrative)
8. [Messages and how to fix them](#8-messages-and-how-to-fix-them)
9. [Tips for trustworthy estimates](#9-tips-for-trustworthy-estimates)
10. [Predicting without the website (API)](#10-predicting-without-the-website-api)
11. [Quick checklist](#11-quick-checklist)

---

## 1. Before you start

The prediction form only appears after these two things exist:

| Requirement | Where to do it | Why |
|---|---|---|
| **A dataset with a numeric price column** (for example `annual_premium`) | **Dataset Explorer** → upload a `.csv` or `.xlsx` | The models learn prices from your historical records |
| **At least one completed training run** with that price column as the target | **Model Training** → choose the target → **Train** | The form is built from the trained model's inputs |

If no model has been trained, the page shows **"No trained model yet"** with a **Go to Model Training** button.

> **Important: the form's fields come from your data.** The app doesn't use a fixed list of questions. Each input box is one of the **feature columns** the model was trained on, with the same name as in your file. A different dataset, or a different feature selection on the Training page, gives a different form.

### Signing in

If the site is password-protected (for example when shared through a public link), your browser shows a sign-in box when you open it:

- **Username:** `team`
- **Password:** ask the person who shared the link (it's stored in `frontend/.env.local` as `SITE_PASSWORD`)

---

## 2. Open the Price Prediction page

1. Open the site:
   - On the computer running the app: `http://localhost:3100`
   - From another device on the same Wi-Fi: `http://<that computer's IP address>:3100`
   - From anywhere else: the public `https://….trycloudflare.com` link you were sent
2. Click **Price Prediction** in the top menu. On a phone, open the menu icon (☰) first.

The page has three parts:

```
┌───────────────────────────────────────────┐  ┌──────────────────────────┐
│ Model                                     │  │ ESTIMATED <PRICE COLUMN> │
│ [ Gradient Boosting (recommended) — … ▾ ] │  │  (your result appears    │
├───────────────────────────────────────────┤  │   here)                  │
│ Feature values                            │  └──────────────────────────┘
│ age *            vehicle_type *           │  ┌──────────────────────────┐
│ [ e.g. 41     ]  [ Select…         ▾ ]    │  │ About this model         │
│ Training range 18 – 79 · whole number     │  │ Test MAE · RMSE · R²     │
│ …                                         │  └──────────────────────────┘
│                     [ Clear ] [ Predict ] │
└───────────────────────────────────────────┘
```

---

## 3. Step 1: Choose a model

At the top of the page, open the **Model** drop-down.

- Models are **grouped by training run**. Each group heading shows the **target** (the price column), the **dataset name** and the **training date**.
- Each option shows the model family and its **test MAE**, for example:
  `Gradient Boosting (recommended) — test MAE 47.66`
- **(recommended)** marks the model with the lowest cross-validated error in that run. **Start with the recommended model.**

| Option | In plain words |
|---|---|
| **Decision Tree** | A single set of if/then rules. Easy to understand, usually the least accurate. |
| **Gradient Boosting** | Hundreds of small trees combined. Usually the most accurate on tabular data. |
| **Neural Network** | A flexible pattern-learner. Good with plenty of data. |

**Test MAE** is the average size of the model's mistakes on data it never saw during training, in the same units as the price. Lower is better.

> **Tip:** switching between models **from the same run** keeps the values you've typed, so you can compare the three estimates for one customer. Switching to a model from a **different run** clears the form, because its fields may differ.

The **About this model** box on the right repeats that model's test MAE, RMSE and R².

---

## 4. Step 2: Fill in the feature values

Under **Feature values** you'll see one input per feature, labelled with the exact column name from your dataset. A red ✱ marks each field as **required**.

The heading confirms the two key rules, for example:

> *All 7 fields are required — nothing is filled in silently. The target "annual_premium" is not an input.*

There are two kinds of field.

### A. Number fields (typed)

Example: `driver_age`, `annual_mileage`, `vehicle_year`, `deductible`

| What you see | What it means |
|---|---|
| **Placeholder** `e.g. 14,788` (grey text in the box) | A typical value, the middle (median) value from the training data. It's only a hint and is **not** submitted unless you type it. |
| **Training range 18 – 79** (under the box) | The smallest and largest values the model saw while learning. |
| **· whole number** | Only whole numbers are accepted (e.g. `3`, not `3.5`). |

How to type numbers:

- Type **digits only**: `15000`, not `15,000`, `$15,000` or `15k`.
- Use a **dot** for decimals: `500.50`.
- Negative numbers are allowed only if they make sense for that column.
- Use the **same units as your dataset** (if the column was in miles, enter miles, not kilometres).

### B. Category fields (drop-down)

Example: `vehicle_type`, `region`, `gender`, `coverage_type`

| What you see | What it means |
|---|---|
| **Select…** drop-down | Pick **one** option. Only values that appeared in the training data are listed. |
| **12 categories seen in training** (under the box) | How many options the model knows for this field. |

- You can't type free text, so spelling is always correct.
- If the value you need **isn't in the list**, the model has never seen it. Choose the closest real option, or retrain with data that includes it. Don't guess.
- Yes/No columns appear as drop-downs with the values exactly as they were in your file (e.g. `Yes`/`No` or `True`/`False`).

### Rules that apply to every field

1. **Every field is required.** The app never fills in a blank for you. If you don't know a value, you can't get an honest estimate for that record yet.
2. **The price itself is never an input.** You're asking the model to estimate it.
3. **Errors appear under the field in red** as soon as you submit, and disappear as soon as you edit that field.

---

## 5. Step 3: Get the estimate

1. Check every field is filled.
2. Click the maroon **Predict <price column>** button (e.g. **Predict annual_premium**). It shows a spinner while working; estimates usually take under a second.
3. The result appears in the dark panel on the right.

Click **Clear** to empty the form and the result and start again.

---

## 6. How to read the result

```
ESTIMATED ANNUAL_PREMIUM
1,515.27 USD
Gradient Boosting · typical error (test MAE) ≈ 25.08 USD
──────────────────────────────────────────────
This is a model estimate based on historical data,
not a guaranteed price.
```

| Part | Meaning |
|---|---|
| **Big number** | The model's estimate for the values you entered. |
| **Unit** (e.g. `USD`) | Shown only if a unit was entered when the model was trained. If none was given, no unit is shown, because the app won't guess a currency. |
| **typical error (test MAE) ≈ …** | On new data, this model's estimates were off by about this much **on average**. Read the result as "about 1,515, give or take roughly 25". This is a rough guide, not a guaranteed range. |
| **Gold warning box** (sometimes) | One or more inputs were **outside the training range**. See below. |
| **Disclaimer** | Always shown. The estimate is a model output, not a quote. |

### The "outside the training range" warning

Example:

> *'driver_age' = 95 is outside the training range [18, 79]; the estimate is an extrapolation.*

You still get an estimate, but the model is guessing beyond anything it learned from. **Treat that result with extra caution.** Tree-based models in particular tend to "flatten out" beyond the edges of the training data.

---

## 7. Worked example (illustrative)

> **Note:** the field names and numbers below are **illustrative only**. They show the process with a typical car-insurance dataset. Your form will show the columns from **your** dataset, and your estimate will differ.

Suppose the model was trained on a dataset with the target `annual_premium` (unit `USD`) and these seven features. You would fill the form like this:

| Field | Type | Hint shown under the box | What you enter |
|---|---|---|---|
| `driver_age` | Number | Training range 18 – 79 · whole number | `22` |
| `vehicle_type` | Drop-down | 6 categories seen in training | `suv` |
| `vehicle_year` | Number | Training range 1995 – 2024 · whole number | `2018` |
| `region` | Drop-down | 5 categories seen in training | `north` |
| `annual_mileage` | Number | Training range 5,000 – 29,999 · whole number | `15000` |
| `prior_claims` | Number | Training range 0 – 3 · whole number | `1` |
| `deductible` | Number | Training range 250 – 749.5 | `500` |

Then:

1. Choose **Gradient Boosting (recommended)** in the Model drop-down.
2. Enter the values above.
3. Click **Predict annual_premium**.
4. Read the result, for example **≈ 1,515 USD** with a typical error of about **25 USD**.

**Comparing what-ifs:** keep the form filled, change one field (e.g. `prior_claims` from `1` to `0`), and click **Predict** again to see how much that factor moves the estimate. You can also switch to the other two models from the same run without retyping anything.

---

## 8. Messages and how to fix them

| Message | Where | What it means | How to fix |
|---|---|---|---|
| **Required.** | Under a field | The field is empty | Enter a value. Every field is needed. |
| **Must be a number.** | Under a number field | Letters, symbols or commas were typed | Type digits only, e.g. `15000` |
| **Must be a whole number.** | Under a number field | A decimal was entered for a whole-number column | Remove the decimal, e.g. `3` instead of `3.5` |
| **Choose one of the listed categories.** / **Not one of the categories seen in training.** | Under a drop-down | The value isn't one the model knows | Pick an option from the list |
| **Some inputs are invalid.** | Above the buttons | The server rejected one or more fields | Fix the fields marked in red, then submit again |
| **'…' is outside the training range …** | Gold box in the result | The estimate is an extrapolation | Double-check the value; treat the estimate cautiously |
| **No trained model yet** | Whole page | No completed training run exists | Go to **Model Training** and train a model |
| **That trained model is not available.** | Above the buttons | The run was deleted, cancelled or failed | Choose another model, or train again |
| **Can't reach the API server. Is the backend running?** | Above the buttons | The site can't contact the prediction service | The person running the app should restart the backend |
| Browser sign-in box keeps reappearing | Browser | Wrong username or password | Username is `team`; ask for the current password |
| Public link doesn't open | Browser | The host computer is asleep or offline, or the tunnel restarted (the link changes each time) | Ask for the current link |

---

## 9. Tips for trustworthy estimates

- **Use the recommended model** unless you have a reason not to.
- **Stay within the training ranges** shown under each number field.
- **Use real values** from the actual policy or customer. Don't type in the placeholder hints as if they were real data.
- **Mind the typical error.** If two estimates differ by less than the test MAE, the model can't reliably tell them apart.
- **Retrain when the data changes.** Estimates reflect the historical data the model learned from. New pricing rules, markets or customer types call for a fresh dataset and a new training run.
- **The estimate isn't a quote.** It shows what similar past records cost, not a binding price.

---

## 10. Predicting without the website (API)

Developers can request estimates directly. Use the same field names and rules as the form.

**1. Find the model and its fields:**

```bash
curl -u team:<password> https://<your-site>/api/models
```

Each entry includes a `run_id`, a `model` key (`decision_tree`, `gradient_boosting` or `neural_network`), and a `feature_schema` listing every field with its type, training range or allowed categories.

**2. Request an estimate:**

```bash
curl -u team:<password> -H "Content-Type: application/json" \
  -d '{
        "run_id": "<run_id from step 1>",
        "model": "gradient_boosting",
        "inputs": {
          "driver_age": 22, "vehicle_type": "suv", "vehicle_year": 2018,
          "region": "north", "annual_mileage": 15000, "prior_claims": 1, "deductible": 500
        }
      }' \
  https://<your-site>/api/predict
```

The response contains `prediction`, `unit`, `test_mae`, `warnings` and `disclaimer`. Invalid inputs return HTTP **422**, with a per-field list in `error.details`. Use `http://localhost:3100` on the host computer. Full interactive API documentation is at `http://localhost:8001/docs` on that computer.

---

## 11. Quick checklist

- [ ] Signed in (if asked)
- [ ] Opened **Price Prediction**
- [ ] Picked a model, ideally the **(recommended)** one
- [ ] Filled in **every** field, with digits only for numbers and a list option for categories
- [ ] Kept number values inside the **training range** where possible
- [ ] Clicked **Predict**
- [ ] Read the estimate **together with** its typical error
- [ ] Checked for a gold **outside the training range** warning
