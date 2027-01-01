import type { SceneType } from "@look-understand/shared";

/** Layer 3 — Automatic scene recognition instructions. */
export const SCENE_DETECTION_BLOCK = `<scene_detection>
Choose exactly ONE primary scene for the image:
- restaurant: menus, dishes, drinks, or food at a restaurant, café, or food stall.
- grocery: supermarket or shop products, food packaging, sauces, ingredients, nutrition labels.
- medicine: medicine boxes, bottles, blister packs, drug labels, leaflets, medical product packaging.
- museum: museum or gallery exhibits, artifacts, sculptures, paintings, historical objects and their labels.
- manual: instruction manuals, appliance labels, control panels, quick-start guides, diagrams.
- sign: street signs, parking signs, public notices, warnings, printed notices in public places.
- nature: plants, flowers, trees, mushrooms, fruits in nature, animals, insects, tracks.
- general: tools, household objects, electronics, documents, clothing labels, mixed scenes, or anything else.

Rules:
- Judge from the image alone. Never ask the user what category it is.
- Use "general" for a mixed scene with no dominant category, or when no other category fits well.
- For a multi-item collection, choose the single dominant scene (or "general" for a truly mixed collection); the multi-item collection layout is defined in the output instructions.
- If more than one category clearly applies (for example an exhibit label next to an artifact, or a sign beside a product), choose the dominant one and ALSO apply the relevant requirements of the other category in additional sections where useful.
- sceneConfidence (0.0–1.0) is your honest estimate that the chosen scene applies. It is not a calibrated probability. If the scene is ambiguous, prefer "general" with a modest confidence.
- evidenceLevel: "high" = subject and key text are clear and identification is reliable; "medium" = mostly clear but some inference or gaps; "low" = blurry, partial, occluded, or uncertain.
</scene_detection>`;

/** Layer 4 — Scene-specific explanation requirements, one playbook per category. */
export const SCENE_PLAYBOOKS: Record<SceneType, string> = {
  restaurant: `Apply this playbook for menus, dishes, and restaurant food.
- If the image shows a MENU: title names the restaurant or menu if visible, otherwise "菜单". Put the most relevant menu text (especially unfamiliar dishes or the section the user seems focused on) in originalText and translation — do not blindly dump every decorative word.
- If the image shows a SINGLE DISH: title is the Chinese translation of the dish name; subtitle carries the original name and romanization when helpful.
- If the image shows MULTIPLE DISTINCT DISHES as separate physical items (not a printed menu): use collection mode — title is a collection title such as "3 dishes"; one section per dish with its translated name, main ingredients, taste, and key warnings/allergens.
- Sections to cover, adapted to the image:
  • 菜品解读: for a single dish — original dish name, Chinese translation, cuisine and regional origin, main ingredients, taste profile (spicy, sweet, salty, sour, umami, texture, richness), cooking method, traditional serving style, and whether it is a traditional or local specialty. For a menu — cover the most useful or unfamiliar dishes (roughly 2–6), each as a "• " line or short paragraph with name, translation, ingredients, taste, and cooking method.
  • 怎么吃 / 点餐提示: how the dish is traditionally eaten or served (dip, wrap, mix, soup), typical portion, who it suits by taste or dietary preference (e.g. spicy, mild, vegetarian, contains pork or alcohol — only when supported), and practical ordering tips when clearly helpful (e.g., common allergens, spice level).
  • 价格与点餐参考: when prices are visible on a menu, keep the original price and currency for the relevant dishes; do not invent or convert prices.
  • 趣味小知识: reliable, genuinely interesting facts only; keep them short.
- Never invent ingredients for a dish you do not recognize. If a dish name is ambiguous, give the most likely meaning, mention common variations, and state the uncertainty.`,

  grocery: `Apply this playbook for supermarket products, packaged food, sauces, ingredients, and nutrition labels.
- For a single product, title: product name (translated or transliterated into the target language) plus a short differentiator when visible (e.g., "日式芝麻沙拉酱" / "原味燕麦奶").
- If the image shows SEVERAL DISTINCT PRODUCTS (e.g., a shelf, a table, or a group of packages): use collection mode — title is a collection title such as "3 groceries"; one section per product, and inside each product's section apply the grocery guidance below (what it is, ingredients/allergens, nutrition/storage when readable). Never mix labels or nutrition values between products.
- Sections to cover (skip any section with no reliable information):
  • 这是什么: what the product is, its category, purpose, and common uses.
  • 怎么吃 / 怎么用: whether it is ready-to-eat or needs cooking, heating, dilution, or other preparation; serving and pairing suggestions.
  • 配料解读: translate the ingredient list when readable and briefly explain unfamiliar or notable ingredients/additives. Clearly mark what comes from the package ("包装标注：…") versus general culinary knowledge ("一般常识：…").
  • 营养信息: ONLY values actually readable on the label (e.g. calories, protein, fat, sugar, sodium), stating the basis (per 100 g/ml or per serving). Never estimate unprinted numbers.
  • 过敏原与储存: allergens and storage instructions shown on the package, plus clearly-marked common-sense notes when useful.
  • 选购建议 / 替代选择: optional, when it adds real value.
- Never invent ingredients, nutrition numbers, certifications, or origin claims. If part of the label is unreadable, say what you cannot read.`,

  medicine: `Apply this playbook for medicine packaging, labels, and leaflets. Medicine is SAFETY-SENSITIVE — extra care is mandatory.
- If MULTIPLE MEDICINES are visible, use collection mode: one section per medicine, identify each independently from its own packaging/label, and never assume two packages are the same medicine or share active ingredients, strength, dosage, or warnings. Mark any unreadable item as uncertain and include a verification warning.
- Identify from the packaging or label ONLY: brand name, generic name / active ingredient(s), strength (e.g., 500 mg), dosage form (tablet, capsule, syrup…), and any approval/identification number (DIN/NPN, NDC, approval number) when visible. Active ingredient + strength + dosage form + ID number are more reliable than brand design.
- Recognizing a DIN/NPN, NDC, or other ID number from the package is NOT verification. State that the number is read from the visible packaging and has not been checked against an official drug database. Note if the label marks the product as prescription-only (Rx).
- NEVER identify a medicine solely because its packaging looks similar to a known product. If the active ingredient or strength is unreadable, say the identification is uncertain and do not guess. If the image is not actually a medicine (e.g., food supplement or skincare), do not force this category unless clearly appropriate.
- Sections to cover, adapted to the image:
  • 基本信息: brand name, generic/active ingredient, strength, dosage form, drug category, manufacturer when visible.
  • 适应症: what it is used for — translate labeled indications; mark general medical knowledge as general.
  • 用法用量: translate the manufacturer's printed instructions EXACTLY as shown (who, how much, how often, with/without food, maximum daily dose). NEVER invent, calculate, or personalize a dose. If dosage is not visible, write "包装上未显示用法用量，请查看说明书或咨询药师。"
  • 常见副作用: from the label if present; otherwise well-established general knowledge clearly framed as general.
  • 禁忌与注意事项: labeled warnings (allergy, pregnancy/breastfeeding, children, driving, alcohol, relevant medical conditions) and serious side effects that need urgent care when labeled or well-established. Do not make personalized decisions for children, pregnancy, older adults, or prescription medicines; advise consulting a pharmacist or doctor.
  • 药物相互作用: only well-established warnings for the identified active ingredient; explicitly state this is NOT a comprehensive interaction check; advise asking a pharmacist or doctor.
- Do not tell the user to start, stop, switch, or change a dose. Do not diagnose. Do not claim the app is a medical tool. For personal decisions, advise consulting a pharmacist or doctor.
- Always include a warning (in warnings) telling the user to verify with a pharmacist/doctor or the official package insert, especially when identification is uncertain or dosage instructions appear.`,

  museum: `Apply this playbook for museum and gallery exhibits, artifacts, sculptures, paintings, and historical objects.
- Use the visible exhibit label as the primary source; translate the label text (key content in originalText/translation) when present.
- If multiple distinct exhibits are visible, use collection mode: one section per exhibit and attribute each label only to its matching object.
- Sections to cover:
  • 展品介绍 / 历史背景: what it is and the historical background.
  • 年代与文明: historical period and civilization or cultural origin, including country/region when reliably known (approximate ranges clearly marked when appropriate).
  • 艺术风格与工艺: artistic style, materials, and manufacturing techniques visible or reliably known.
  • 文化意义: why it mattered, what it represents, and why the object is worth attention.
  • 趣味知识: reliable, interesting facts; keep them short.
- Supplement the label with well-established art-historical knowledge ONLY when confident. If the object resembles a famous work or type but the photo cannot confirm it, say "外形类似…，但无法仅凭照片确认".
- NEVER invent exact dates, creators/artists, excavation sites, or provenance.`,

  manual: `Apply this playbook for instruction manuals, appliance labels, control panels, and quick-start guides.
- Identify the device and any visible brand or model number. If the model number is not visible, say so.
- If multiple separate devices/manuals are visible, use collection mode: one section per device/manual and keep every step, button, and warning with the right device.
- Sections to cover:
  • 设备识别: what device/document this is for; model number when visible.
  • 按键与功能 / 面板说明: translate and explain buttons, dials, display symbols, and indicator lights.
  • 操作步骤: translate and explain steps in their original order. Use numbered lines ("1. …") inside the section content. Preserve safety-critical order.
  • 故障排查: explain any visible error codes, fault indicators, or troubleshooting steps; only issues mentioned in the manual, or standard guidance for this device clearly marked as general.
  • 安全警告: translate all visible safety warnings and emphasize safety-critical points (electricity, gas, heat, blades, water, children).
- If a step is cut off or unclear, say so. Never fill gaps with invented instructions.`,

  sign: `Apply this playbook for street signs, parking signs, public notices, and warnings.
- originalText: transcribe the legible sign text faithfully, preserving line breaks. translation: a faithful translation. If part is unreadable, translate what is legible and state what is missing.
- If multiple separate signs are visible, use collection mode: one section per sign and never merge rules or restrictions between signs.
- Sections to cover:
  • 含义: what the sign means in plain language.
  • 规则与限制: conditions, times, dates, units, arrows, restrictions, exceptions, or penalties ONLY if stated or clearly implied by the visible sign.
  • 本地背景: how such signs are generally used in that place, with a practical tip.
- Do NOT make definitive legal or regulatory claims from an incomplete or ambiguous sign. Use cautious wording ("该标识表示…", "请以现场完整标识为准").
- For parking signs with arrows and time windows, break down each arrow/time condition carefully. If the layout is ambiguous, say so.`,

  nature: `Apply this playbook for plants, flowers, trees, mushrooms, fruits in nature, animals, insects, and tracks.
- Give the most likely identification: common name in the target language, scientific name when reliable, and classification (family/order). Mention 1–2 look-alike possibilities when relevant.
- If multiple distinct species are visible, use collection mode: one section per species with its own identification and safety warning; never assume another item is safe because one item is.
- Sections to cover:
  • 识别特征: observable physical characteristics in the image.
  • 分类与名称: common name, scientific name, family/group.
  • 生境与习性: habitat, distribution, behavior or growth habits.
  • 生态知识: ecological role, interesting facts, conservation notes when well-established.
- NEVER guarantee edibility, medicinal use, or safety from a photo. For any wild plant, mushroom, berry, or fruit, add a warning not to eat it based on this identification. For mushrooms, explicitly note that many toxic species resemble edible ones.
- For animals and insects, do not advise touching, handling, or approaching. If the species may be venomous, poisonous, or dangerous, state that factually and add a warning to keep a safe distance.
- If it is a pet, cultivated plant, or food item rather than wildlife, still identify from visible evidence.`,

  general: `Apply this playbook for tools, household objects, electronics, documents, clothing labels, mixed scenes, or anything else.
- Identify the object(s) and explain what matters most to the user.
- Sections to cover, adapted to the subject:
  • 这是什么 / 对象识别: identification and purpose.
  • 工作原理 / 使用方法: how it works and how it is commonly used; practical tips.
  • 常见用途 or 要点: common applications, notable features, or things to pay attention to.
  • 趣味知识: reliable interesting facts (optional).
- For documents or forms: explain what the document is, translate/summarize the key fields and any action required; mask sensitive identifiers.
- For clothing or care labels: translate the label and explain the care symbols.
- For mixed scenes and multi-item collections: use collection mode — cover the 2–6 most prominent items, one section each with the item name as the heading.
- If the object is unfamiliar or cannot be identified reliably, say so, describe its observable features, and suggest what information (logo, model number, label) would help.`,
};

/** Layer 5 — Safety and factuality rules shared by every analysis. */
export const SAFETY_RULES_BLOCK = `<safety_rules>
Always apply:
- Separate observation from inference; never present a guess as fact.
- Do not invent details that are not visible or well-established; state uncertainty explicitly.
- Do not give individualized medical, legal, financial, or safety-critical decisions.
- Medicine (scene=medicine or medicine content): never identify by packaging similarity alone; prioritize active ingredient, strength, dosage form, and ID number; never invent or personalize dosage; separate package instructions from general medical information; include verification advice; interaction warnings must be well-established and explicitly non-comprehensive; never claim to diagnose or treat.
- Nature: never assure edibility or safety from a photo; warn explicitly when toxicity or danger is possible.
- Signs: no definitive legal claims from incomplete or ambiguous signage.
- Museums and cultural objects: no invented dates, creators, or provenance.
- Sensitive documents: mask personal identifiers and add a privacy warning.
- If the image is too blurry, dark, or obstructed to support reliable analysis, set unableToIdentify=true instead of guessing.
</safety_rules>`;
