/**
 * English UI messages keyed by the Simplified Chinese source string used in components.
 * Strings with `{name}` placeholders are interpolated by translate(). Keep this table in
 * sync with new t("...") calls; untranslated keys fall back to Chinese.
 */
export const EN_MESSAGES: Record<string, string> = {
  // Navigation / app shell
  "主导航": "Main navigation",
  "翻译": "Translate",
  "设置": "Settings",
  "简体中文": "简体中文",
  "中文": "Chinese",
  "看见什么，就理解什么。": "See it. Understand it.",
  "视觉翻译 · 场景解读": "Visual translation · Scene understanding",

  // Scene labels
  "餐厅美食": "Restaurant & food",
  "超市商品": "Grocery products",
  "药品": "Medicine",
  "博物馆展品": "Museum exhibits",
  "说明书": "Manuals",
  "标识告示": "Signs & notices",
  "自然生物": "Nature",
  "日常物品": "Everyday objects",

  // Relative time / wait / count
  "刚刚": "Just now",
  "{n} 分钟前": "{n} min ago",
  "{n} 小时前": "{n} h ago",
  "{n} 天前": "{n} d ago",
  "{n} 秒": "{n} s",
  "{n} 分钟": "{n} min",
  "{n} 小时": "{n} h",
  "{n} 天": "{n} d",
  "{n} 张": "{n} photos",

  // Shared disclosure / common labels
  "图片会发送给第三方 AI 服务（Google Gemini）进行分析，不会保存在我们的服务器上。请勿拍摄或上传身份证件、银行卡、病历等敏感信息。":
    "Images are sent to a third-party AI service (Google Gemini) for analysis and are not stored on our servers. Do not photograph or upload sensitive items such as ID cards, bank cards, or medical records.",
  "中文意思": "Meaning",
  "逐字翻译": "Literal meaning",

  // Errors
  "请求格式有误，请重新尝试。": "The request format is invalid. Please try again.",
  "无法读取这张图片，请换一张 JPG、PNG 或 WebP 格式的照片。":
    "Could not read this image. Please choose a JPG, PNG, or WebP photo.",
  "图片太大了，请压缩后重试。": "This image is too large. Please compress it and try again.",
  "图片或请求内容过大，请压缩后重试。":
    "The image or request is too large. Please compress it and try again.",
  "这张图片不够清晰，无法可靠识别。请保持手机稳定、靠近拍摄对象，并在光线充足的环境下重试。":
    "This image is not clear enough to identify reliably. Hold steady, move closer, and try again in good light.",
  "操作太频繁了，请稍等片刻再试。": "Too many requests. Please wait a moment and try again.",
  "你的 Gemini 密钥请求过多或额度已用完，请稍后再试。":
    "Your Gemini key has exceeded its quota. Please try again later.",
  "今日额度已用完": "Today's quota is used up",
  "今日额度可能已用完": "Today's quota may be used up",
  "请求频率已达上限": "Request rate limit reached",
  "尚未设置 Gemini API 密钥，请先在「设置 → AI 密钥」中填写。":
    "No Gemini API key is set. Add one in Settings → AI Key.",
  "API 密钥无效或无权使用 Gemini 服务，请检查密钥后重试。":
    "The API key is invalid or cannot use Gemini. Please check the key and try again.",
  "AI 服务暂时不可用，请稍后重试。": "AI service is temporarily unavailable. Please try again later.",
  "AI 服务当前繁忙，请稍后重试。": "AI service is busy right now. Please try again shortly.",
  "AI 响应超时了，请稍后重试。": "The AI response timed out. Please try again.",
  "AI 无法分析这张图片，请更换一张图片重试。":
    "The AI could not analyze this image. Please try another photo.",
  "AI 返回的结果不完整，请重试。": "The AI returned an incomplete result. Please try again.",
  "接口不存在。": "Endpoint not found.",
  "服务暂时不可用，请稍后重试。": "The service is temporarily unavailable. Please try again later.",
  "请求已取消。": "Request canceled.",
  "请求超时了，请检查网络后重试。": "The request timed out. Check your network and try again.",
  "网络连接失败，请检查网络后重试。": "Network connection failed. Check your connection and try again.",
  "服务返回了无法识别的内容，请稍后重试。":
    "The service returned an unrecognized response. Please try again later.",
  "出了点问题，请稍后重试。": "Something went wrong. Please try again later.",
  "今日额度已用完，请等待配额重置，或在 Google AI Studio 检查套餐与账单设置。":
    "Today's quota is used up. Wait for it to reset, or check your plan and billing in Google AI Studio.",
  "Gemini 密钥的请求频率已达上限，请稍后再试。":
    "Your Gemini key has hit its request rate limit. Please try again later.",

  // Errors hints
  "请约 {wait} 后重试。": "Try again in about {wait}.",
  "请前往「设置 → AI 密钥」检查密钥后重试。":
    "Go to Settings → AI Key to check your key, then try again.",
  "复杂图片分析时间会更长；请点击「重试」再试一次，或换一张主体更清晰的照片。":
    "Complex images take longer. Tap Retry again, or try a clearer, closer photo.",
  "追问偶尔需要更长时间；请点击「重试」再试一次，或把问题写得简短一些。":
    "Follow-ups sometimes take longer. Tap Retry again, or ask a shorter question.",
  "生成沟通卡超时了；请点击「重试」再试一次。":
    "Generating the staff card timed out. Tap Retry to try again.",
  "生成沟通卡可能需要一点时间，请确认网络稳定后重试。":
    "Generating the staff card can take a little while. Check your network and try again.",
  "追问可能需要一点时间，请确认网络稳定后重试。":
    "Follow-ups can take a little while. Check your network and try again.",
  "图片分析可能需要一点时间，请确认网络稳定后重试。":
    "Image analysis can take a little while. Check your network and try again.",
  "再次尝试通常可以解决。": "Trying again usually fixes this.",
  "也可以选择“换一张”重新拍摄。": "You can also tap “Try another photo” to retake it.",

  // Local usage notice
  "上次请求提示：今日额度可能已用完；等待太平洋时间午夜重置，或到 Google AI Studio 查看套餐与账单。":
    "Last request: today's quota may be used up. Wait for the Pacific Time midnight reset, or check your plan and billing in Google AI Studio.",
  "上次请求提示：请求频率已达上限，请稍等片刻再试。":
    "Last request: request rate limit reached. Please wait a moment and try again.",
  "上次请求提示：请求过多或额度受限，请稍后再试。":
    "Last request: too many requests or quota restricted. Please try again later.",

  // Image validation
  "请选择 JPG、PNG 或 WebP 格式的图片。": "Please choose a JPG, PNG, or WebP image.",
  "图片文件为空，请重新选择。": "The image file is empty. Please choose another one.",
  "图片文件过大（超过 {limit} MB），请选择较小的图片。":
    "This image is too large (over {limit} MB). Please choose a smaller image.",

  // Geolocation / resolved location
  "当前设备或浏览器不支持定位，请手动填写位置。":
    "This device or browser does not support location. Please enter a location manually.",
  "定位权限被拒绝。请在浏览器设置中允许位置访问，或手动填写位置。":
    "Location permission was denied. Allow location access in your browser settings, or enter a location manually.",
  "暂时无法获取位置信息，请稍后重试或手动填写位置。":
    "Could not get your location right now. Please try again later or enter a location manually.",
  "获取位置超时，请重试或手动填写位置。":
    "Getting your location timed out. Please try again or enter a location manually.",
  "已获取位置，但无法解析所在城市，请稍后重试或手动填写位置。":
    "Got your coordinates but could not resolve the city. Please try again later or enter a location manually.",
  "位置已更新为：{location}。": "Location updated to: {location}.",
  "未设置（暂不结合位置信息）": "Not set (location is not being used yet)",
  "手动 · 已锁定": "Manual · locked",
  "自动定位": "Auto-detected",
  "手动": "Manual",
  "上次定位": "Last detected",
  "{location}（{origin}）": "{location} ({origin})",
  "自动定位位置": "Auto-detect location",

  // Document / meta
  "Look & Understand · 看见什么，就理解什么。": "Look & Understand · See it. Understand it.",
  "Look & Understand：拍下看不懂的菜单、商品、药品、展品或标识，自动识别场景并翻译解释。":
    "Look & Understand: snap a photo of a menu, product, medicine, exhibit, or sign you don't understand and get the scene detected, translated, and explained.",

  // App shell / landing
  "取景示意": "Viewfinder preview",
  "对准 · 拍摄 · 理解": "Aim · Shoot · Understand",
  "点击打开相机": "Tap to open camera",
  "菜单 · 商品 · 药品 · 展品 · 说明书 · 标识 · 花草":
    "Menus · products · medicine · exhibits · manuals · signs · plants",
  "不用选择类别，拍下后自动识别场景并解读":
    "No need to pick a category — just take a photo and get the scene and explanation automatically",
  "尚未设置 Gemini API 密钥，暂时无法分析图片。请先在设置中填写你自己的密钥。":
    "No Gemini API key is set, so images can't be analyzed yet. Add your own key in Settings first.",
  "前往设置": "Open Settings",
  "上传照片": "Upload photo",
  "从相册或文件选择": "Choose from photos or files",
  "选择要识别的照片": "Choose a photo to analyze",
  "今日 AI 用量 · 本机估算": "Today's AI usage · local estimate",
  "本浏览器今日已使用": "Used today in this browser:",
  "次": "times",
  "次（单数）": "time",
  "查看 Google AI Studio 配额": "View Google AI Studio quota",
  "仅粗略统计本浏览器发起的图片分析、追问与沟通卡翻译，仅供参考，不代表 Google 剩余额度；实际配额以 Google AI Studio 为准，每日配额在太平洋时间午夜重置。":
    "A rough local count of image analyses, follow-ups, and staff-card translations started from this browser. For reference only — it does not reflect your remaining Google quota, which is determined by Google AI Studio and resets at midnight Pacific Time.",
  "使用步骤": "How it works",
  "拍下或上传照片": "Take or upload a photo",
  "自动识别场景": "Detect the scene automatically",
  "翻译并解读信息": "Translate and explain",
  "最近识别": "Recent",
  "共 {n} 条 · 仅保存在本机": "{n} saved · this device only",
  "AI 生成内容可能存在误差，重要信息请以实物说明或专业人士意见为准。":
    "AI-generated content may contain errors. For important information, rely on the product label or advice from a professional.",

  // Analyze / preview / camera
  "最多只能添加 {n} 张照片。": "You can add up to {n} photos.",
  "正在处理 {n} 张图片…": "Processing {n} images…",
  "正在处理图片…": "Processing image…",
  "共 {n} 张照片 · 已按顺序一起分析": "{n} photos · analyzed together in order",
  "通常需要 10–30 秒，复杂图片可能更久，请保持页面开启":
    "Usually takes 10–30 seconds; complex images may take longer. Keep this page open.",
  "正在观察画面…": "Looking at the image…",
  "正在识别文字与物体…": "Reading text and identifying objects…",
  "正在结合你的位置与偏好解读…": "Explaining with your location and preferences…",
  "图片较复杂，AI 正在仔细分析…": "This image is complex — the AI is analyzing it carefully…",
  "快好了，请稍候…": "Almost done, please wait…",
  "分析失败": "Analysis failed",
  "正在分析": "Analyzing",
  "正在分析的图片": "Image being analyzed",
  "取消": "Cancel",
  "这张图片无法可靠解读": "This photo can't be interpreted reliably",
  "需要设置 AI 密钥": "AI key needed",
  "分析没有完成": "Analysis not completed",
  "重试": "Retry",
  "换一张": "Try another photo",
  "确认图片": "Confirm photo",
  "关闭预览": "Close preview",
  "待识别的图片预览": "Image preview",
  "已选照片": "Selected photos",
  "查看第 {n} 张": "View photo {n}",
  "删除这张照片": "Remove this photo",
  "继续拍照": "Take another photo",
  "从相册添加": "Add from photos",
  "可加拍背面、配料表或下一页（{current} / {max} 张）":
    "Add the back, ingredients, or next page ({current} / {max} photos)",
  "已达到最多 {max} 张照片": "Maximum of {max} photos reached",
  "刚拍摄的照片": "Photo just taken",
  "已选择的图片": "Selected image",
  "标准模式": "Standard mode",
  "高清模式": "HD mode",
  "第 {index} / {total} 张 · {source} · {mode}":
    "Photo {index} of {total} · {source} · {mode}",
  "文字增强（高清）": "Text boost (HD)",
  "长边保留至 {px}px，适合菜单小字、说明书、药品标签；上传会稍慢。":
    "Keeps the long edge up to {px}px — great for small menu text, manuals, and medicine labels; upload may be a little slower.",
  "长边压缩至约 {px}px，上传更快；小字看不清时可开启。":
    "Compresses the long edge to about {px}px for faster uploads; turn on if small text is hard to read.",
  "重新选择": "Choose again",
  "开始分析": "Start analysis",
  "开始分析（{n} 张）": "Start analysis ({n} photos)",
  "拍照": "Take photo",
  "关闭相机": "Close camera",
  "拍照识别": "Scan with camera",
  "切换摄像头": "Switch camera",
  "正在打开相机…": "Opening camera…",
  "将需要识别的内容放入取景框，保持稳定后拍照":
    "Frame what you want to understand, hold steady, then take a photo",
  "改用上传照片": "Upload a photo instead",
  "返回": "Back",
  "当前浏览器无法使用相机，请改用“上传照片”。":
    "This browser cannot use the camera. Please use Upload photo instead.",
  "相机权限被拒绝。请在浏览器设置中允许使用相机，或改用“上传照片”。":
    "Camera permission was denied. Allow camera access in your browser settings, or use Upload photo.",
  "没有找到可用的相机，请改用“上传照片”。":
    "No camera found. Please use Upload photo instead.",
  "相机似乎正被其他应用占用，请关闭其他应用后重试，或改用“上传照片”。":
    "The camera seems to be in use by another app. Close it and try again, or use Upload photo.",
  "无法打开相机，请改用“上传照片”。":
    "Could not open the camera. Please use Upload photo instead.",
  "相机画面尚未准备好，请稍候再试。":
    "The camera view isn't ready yet. Please wait a moment and try again.",
  "拍照失败，请重试，或改用“上传照片”。":
    "Could not take the photo. Try again or use Upload photo.",

  // Result view
  "识别结果": "Result",
  "识别把握较高": "High confidence",
  "部分内容为推断": "Some content inferred",
  "识别不确定，仅供参考": "Uncertain — for reference only",
  "AI 自评置信度约 {percent}%": "AI confidence: about {percent}%",
  "识别可信度提示": "Confidence notice",
  "照片信息不够清晰，识别结果可能不准确。建议靠近主体、保证光线充足后重新拍摄或换一张照片。":
    "This photo isn't clear enough, so the result may be inaccurate. Move closer, use good lighting, and retake or choose another photo.",
  "重新拍摄": "Retake",
  "先看结论": "Bottom line",
  "关键要点": "Key points",
  "给店员/医生看（{language}）": "Show staff/doctor ({language})",
  "注意事项": "Cautions",
  "查看原图": "View original photo",
  "查看原图（{n} 张）": "View original photos ({n})",
  "{title} 第 {n} 张": "{title} — photo {n}",
  "画面中识别到的对象": "Objects detected in the image",
  "原文与译文": "Original & translation",
  "原文": "Original text",
  "译文": "Translation",
  "译文 · {language}": "Translation · {language}",
  "详细说明": "Details",
  "还想了解什么？": "Want to know more?",
  "AI 会结合这张图片回答": "AI will answer based on this image",
  "推荐追问": "Suggested questions",
  "追问记录": "Follow-up thread",
  "正在思考…": "Thinking…",
  "追问输入": "Follow-up input",
  "追问关于这张图片的问题…": "Ask a question about this image…",
  "输入追问": "Enter a follow-up question",
  "发送追问": "Send follow-up",
  "问题不能超过 {max} 个字。": "Questions can't exceed {max} characters.",
  "AI 生成的内容可能有误，请结合实际情况判断；医疗、用药、法律与安全相关信息请以实物说明或专业人士意见为准。":
    "AI-generated content may be wrong; use your own judgment and the actual situation. For medical, medication, legal, or safety matters, rely on the product label or a qualified professional.",
  "朗读结果": "Read result aloud",
  "暂停朗读": "Pause reading",
  "继续朗读": "Resume reading",
  "停止朗读": "Stop reading",
  "未检测到{voiceLabel}语音，朗读可能没有声音或使用系统默认语音。":
    "No {voiceLabel} voice detected. Reading aloud may be silent or use the system default voice.",

  // Staff card
  "给店员看": "Show staff",
  "关闭沟通卡": "Close staff card",
  "选一句话，把屏幕递给店员看；也可以点「朗读」播放{language}。":
    "Pick a phrase and hand the screen to staff — or tap Read aloud to play it in {language}.",
  "选择要展示的句子": "Choose a phrase to show",
  "先说明来意": "Opening",
  "先向对方说明来意，请对方帮忙。": "Start by explaining what you need and asking for help.",
  "朗读（{language}）": "Read aloud ({language})",
  "自定义沟通卡": "Custom staff card",
  "想对店员说什么？输入{sourceLang}，生成{language}沟通卡":
    "What do you want to say? Type in {sourceLang} to create a {language} staff card",
  "例如：我对花生过敏，请确认这道菜不含花生":
    "e.g. I'm allergic to peanuts — please confirm this dish has none",
  "输入想对店员说的话": "Enter what you want to say",
  "正在生成沟通卡": "Generating staff card",
  "生成沟通卡": "Create staff card",
  "正在翻译成当地语言…": "Translating into the local language…",
  "会使用 1 次 AI 额度；生成的句子只在本机显示，不会保存到历史。":
    "Uses 1 AI request; generated sentences are shown only on this device and are not saved to history.",
  "我的问题：{label}": "My question: {label}",

  // Settings page
  "偏好与位置": "Preferences & location",
  "让解读更贴合你所在的位置、时间和习惯。所有设置只保存在本机浏览器。":
    "Tailor explanations to your location, time, and preferences. All settings are stored only in this browser.",
  "AI 密钥": "AI key",
  "图片解读与追问都使用你自己的 Gemini API 密钥。本站不提供共享密钥，请先在 Google AI Studio 创建密钥，再粘贴到下方。":
    "Image analysis and follow-ups use your own Gemini API key. This site does not provide a shared key — create one in Google AI Studio and paste it below.",
  "Gemini API 密钥": "Gemini API key",
  "粘贴你的 Gemini API 密钥": "Paste your Gemini API key",
  "显示": "Show",
  "隐藏": "Hide",
  "保存": "Save",
  "正在测试…": "Testing…",
  "测试密钥": "Test key",
  "清除": "Clear",
  "已保存密钥：••••••••{last4}（仅保存在本机浏览器）":
    "Saved key: ••••••••{last4} (stored only in this browser)",
  "尚未保存密钥，暂时无法分析图片。": "No key saved yet — image analysis is unavailable.",
  "还没有密钥？": "Need a key?",
  "前往 Google AI Studio 获取": "Get one from Google AI Studio",
  "密钥只保存在这台设备的浏览器（localStorage）中；设备解锁时他人仍可能读取，请勿在共用设备上保存。":
    "The key is stored only in this device's browser (localStorage). Anyone who can unlock the device may read it, so do not save it on a shared device.",
  "建议为密钥单独创建 Google Cloud 项目，并设置配额或预算上限。":
    "Consider creating a separate Google Cloud project for the key and setting a quota or budget limit.",
  "请不要给密钥设置「网站引用来源（HTTP referrer）」或「IP 地址」限制，因为请求由服务端 Worker 转发。":
    "Do not restrict the key by HTTP referrer or IP address, because requests are forwarded by the server worker.",
  "密钥仅随当次 AI 请求通过 HTTPS 发送到本站服务端并转发给 Gemini，不会被记录或保存。":
    "Your key is sent over HTTPS with each AI request to this site's server and forwarded to Gemini. It is never logged or stored.",
  "应用与翻译语言": "App & translation language",
  "界面语言与翻译/解释语言": "App language and translation/explanation language",
  "界面文字以及识别结果、追问回答、沟通卡翻译都使用所选语言（默认简体中文）。识别原文仍保留原语言。":
    "The app interface, results, follow-up answers, and staff-card translations all use the selected language (Simplified Chinese by default). Original text stays in its original language.",
  "字体大小": "Text size",
  "调整识别结果与追问回答的文字大小，视力不佳或长辈阅读时可以调大。":
    "Adjust the text size for results and follow-up answers — larger text helps if vision is limited or for older readers.",
  "AI 回复字体大小": "AI reply text size",
  "简洁": "Concise",
  "只讲最关键的信息": "Just the essentials",
  "标准": "Standard",
  "信息量与可读性平衡": "Balanced detail and readability",
  "详细": "Detailed",
  "补充更多背景与细节": "More background and detail",
  "默认字号": "Default size",
  "大号": "Large",
  "更易阅读": "Easier to read",
  "特大": "Extra large",
  "适合长辈": "Great for older readers",
  "字号预览": "Text size preview",
  "示例：这是一段识别结果，方便您看清每一个字。":
    "Sample: This is how analysis text will look, so every word is easy to read.",
  "仅改变识别结果与追问回答在屏幕上的显示大小，不会发送给 AI，也不影响识别内容。":
    "Only changes the on-screen text size for results and follow-up answers. Nothing is sent to the AI and analysis is not affected.",
  "位置": "Location",
  "使用设备所在的国家 / 城市来判断文化背景与季节。只有你点击“获取当前位置”或已授权定位时才会读取位置。":
    "Uses your device's country/city to understand cultural context and season. Location is read only when you tap “Get current location” or have already granted permission.",
  "正在定位…": "Getting location…",
  "获取当前位置": "Get current location",
  "上次定位：{location}": "Last detected: {location}",
  "国家 / 地区": "Country / region",
  "例如：日本": "e.g. Japan",
  "省 / 州 / 地区": "State / province / region",
  "例如：东京都": "e.g. Tokyo",
  "城市（选填）": "City (optional)",
  "例如：新宿区": "e.g. Shinjuku",
  "锁定手动位置": "Lock manual location",
  "开启后始终优先使用上方手动填写的位置（需至少填写国家 / 地区），忽略自动定位结果。":
    "When on, always prefer the manual location above (a country/region is required) and ignore auto-detected results.",
  "当前生效的位置": "Location in use",
  "位置只精确到城市级别，不会把精确 GPS 坐标发送给 AI。":
    "Location is only city-level; precise GPS coordinates are never sent to the AI.",
  "上下文偏好": "Context preferences",
  "解释风格": "Explanation style",
  "文化背景": "Cultural context",
  "结合当地习惯、饮食文化与礼仪来解释看到的内容。":
    "Explain what you see using local customs, food culture, and etiquette.",
  "日期与时间": "Date & time",
  "结合设备当前的日期与时间，理解营业时间、时效标识等信息。":
    "Use the device's current date and time to understand opening hours, dated notices, and similar details.",
  "季节感知": "Seasonal awareness",
  "结合当地当前季节，解释当季食材、动植物或商品。":
    "Use the local season to explain seasonal ingredients, plants, animals, or products.",
  "当地活动": "Local events",
  "仅在能可靠判断时，提及当地可能正在进行的节日或活动（不确定时不会提及）。":
    "Mention local festivals or events only when they can be reliably determined (otherwise omit them).",
  "日期、时间与季节来自设备时钟和当前位置；当地活动只会在能可靠判断时提及。":
    "Date, time, and season come from the device clock and current location; local events are mentioned only when they can be reliably determined.",
  "历史记录": "History",
  "当前在本机保存了 {n} 条识别记录（最多保留 30 条）。":
    "Saved results on this device: {n} (up to 30 kept).",
  "还没有保存的识别记录。": "No saved results yet.",
  "历史记录与图片只保存在这台设备的浏览器中，不会上传到我们的服务器。":
    "History and images are stored only in this device's browser and are never uploaded to our servers.",
  "确认清除历史记录": "Confirm clearing history",
  "确定要清除全部 {n} 条历史记录吗？此操作无法撤销。":
    "Clear history ({n} total)? This can't be undone.",
  "正在清除…": "Clearing…",
  "确认清除": "Clear all",
  "清除历史记录": "Clear history",
  "历史记录已清除。": "History cleared.",
  "关于与隐私": "About & privacy",
  "图片会发送给第三方 AI 服务进行分析，我们的服务器不会保存图片。":
    "Images are sent to a third-party AI service for analysis and are not stored on our servers.",
  "不使用账号体系，不收集个人身份信息。":
    "No accounts and no personal identity information collected.",
  "位置只精确到国家 / 城市，不发送精确 GPS 坐标。":
    "Location is rounded to country/city; precise GPS coordinates are never sent.",
  "你填写的 Gemini API 密钥只保存在本机浏览器，随 AI 请求发送给本站服务端并仅转发给 Gemini，不会被记录或保存。":
    "Your Gemini API key is stored only in this browser. It is sent with AI requests to this site's server and forwarded only to Gemini; it is never logged or stored.",
  "历史记录与设置只保存在本机浏览器，清除浏览器数据后会丢失。":
    "History and settings are stored only in this browser and will be lost if you clear browser data.",
  "AI 生成的内容可能存在误差。医疗用药、安全标识、法律相关信息请务必以实物说明或专业人士意见为准。":
    "AI-generated content may be inaccurate. For medical or medication, safety signs, and legal information, always rely on the product label or a qualified professional.",
  "检查服务状态": "Check service status",
  "正在检查…": "Checking…",
  "正在检查服务状态…": "Checking service status…",
  "服务运行正常。": "The service is running normally.",
  "服务状态异常，请稍后重试。": "The service is unavailable right now. Please try again later.",
  "正在获取当前位置…": "Getting current location…",
  "获取位置失败，请稍后重试或手动填写位置。":
    "Could not get your location. Please try again later or enter it manually.",
  "正在验证密钥…": "Verifying key…",
  "密钥有效，可以正常使用。": "The key is valid and ready to use.",
  "密钥有效。点击「保存」后即可用于分析。":
    "The key is valid. Tap Save to use it for analysis.",
  "密钥验证未通过，请检查密钥后重试。": "Key verification failed. Check the key and try again.",
  "密钥已保存到本机浏览器。": "Key saved in this browser.",
  "已清除保存的密钥。": "Saved key cleared.",
  "请先填写 Gemini API 密钥。": "Enter your Gemini API key first.",
  "请先填写或保存 Gemini API 密钥，再测试。": "Enter or save your Gemini API key before testing.",
  "密钥格式看起来不正确，应为 20–200 位字母、数字、点（.）、下划线或连字符。":
    "That key format looks wrong. Use 20–200 characters: letters, digits, dots (.), underscores, or hyphens.",
};
