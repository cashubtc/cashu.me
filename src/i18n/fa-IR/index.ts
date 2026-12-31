export default {
  global: {
    copy_to_clipboard: {
      success: "در کلیپ‌بورد کپی شد!",
    },
    actions: {
      add_mint: {
        label: "افزودن مینت",
      },
      cancel: {
        label: "لغو",
      },
      copy: {
        label: "کپی",
      },
      close: {
        label: "بستن",
      },
      enter: {
        label: "تأیید",
      },
      lock: {
        label: "قفل",
      },
      paste: {
        label: "چسباندن",
      },
      receive: {
        label: "دریافت",
      },
      scan: {
        label: "اسکن",
      },
      send: {
        label: "ارسال",
      },
      pay: {
        label: "پرداخت",
      },
      swap: {
        label: "سواپ",
      },
      update: {
        label: "به‌روزرسانی",
      },
    },
    inputs: {
      mint_url: {
        label: "آدرس URL مینت",
      },
    },
  },
  common: {
    fee: "کارمزد",
  },
  MultinutPicker: {
    payment: "پرداخت Multinut",
    selectMints: "یک یا چند مینت را برای انجام پرداخت انتخاب کنید.",
    totalSelectedBalance: "مجموع موجودی انتخاب‌شده",
    multiMintPay: "پرداخت چند‌مینتی",
    balanceNotEnough: "موجودی چند‌مینتی برای پرداخت این اینویس کافی نیست",
    failed: "پردازش ناموفق بود: {error}",
    paid: "{amount} از طریق لایتنینگ پرداخت شد",
  },
  wallet: {
    notifications: {
      balance_too_low: "موجودی خیلی کم است",
      received: "{amount} دریافت شد",
      fee: " (کارمزد: {fee})",
      could_not_request_mint: "درخواست از مینت ممکن نشد",
      invoice_still_pending: "اینویس هنوز در انتظار است",
      paid_lightning: "{amount} از طریق لایتنینگ پرداخت شد",
      payment_pending_refresh:
        "پرداخت در انتظار است. اینویس را دستی بازخوانی کنید.",
      sent: "{amount} ارسال شد",
      token_still_pending: "توکن هنوز در انتظار است",
      history_save_failed: "ذخیره در تاریخچه ممکن نشد",
      history_delete_failed: "حذف از تاریخچه ممکن نشد",
      received_lightning: "{amount} از طریق لایتنینگ دریافت شد",
      lightning_payment_failed: "پرداخت لایتنینگ ناموفق بود",
      failed_to_decode_invoice: "رمزگشایی اینویس ناموفق بود",
      unsupported_legacy_qr: "کد QR قدیمی پشتیبانی نمی‌شود",
      legacy_qr_not_supported:
        "این کد QR قدیمی متعلق به فروشنده‌ای پشتیبانی‌شده نیست",
      invalid_lnurl: "LNURL نامعتبر است",
      lnurl_error: "خطای LNURL",
      no_amount: "مبلغی وارد نشده",
      no_lnurl_data: "داده‌ای برای LNURL وجود ندارد",
      no_price_data: "داده‌ی قیمت در دسترس نیست.",
      please_try_again: "لطفاً دوباره تلاش کنید.",
      trying_again: "تلاش دوباره...",
      no_bolt12_mint:
        "هیچ‌کدام از مینت‌های شما از پیشنهادهای BOLT12 پشتیبانی نمی‌کنند",
      no_bolt11_mint:
        "هیچ‌کدام از مینت‌های شما از اینویس‌های BOLT11 پشتیبانی نمی‌کنند",
    },
    mint: {
      notifications: {
        already_added: "این مینت قبلاً اضافه شده است",
        added: "مینت اضافه شد",
        not_found: "مینت پیدا نشد",
        activation_failed: "فعال‌سازی مینت ناموفق بود",
        no_active_mint: "هیچ مینت فعالی وجود ندارد",
        unit_activation_failed: "فعال‌سازی واحد ناموفق بود",
        unit_not_supported: "این واحد توسط مینت پشتیبانی نمی‌شود",
        activated: "مینت فعال شد",
        could_not_connect: "اتصال به مینت ممکن نشد",
        could_not_get_info: "دریافت اطلاعات مینت ممکن نشد",
        could_not_get_keys: "دریافت کلیدهای مینت ممکن نشد",
        could_not_get_keysets: "دریافت کی‌ست‌های مینت ممکن نشد",
        mint_validation_error: "خطا در اعتبارسنجی مینت",
        removed: "مینت حذف شد",
        error: "خطای مینت",
      },
    },
  },
  MainHeader: {
    menu: {
      settings: {
        title: "تنظیمات",
        settings: {
          title: "تنظیمات",
          caption: "پیکربندی کیف پول",
        },
      },
      terms: {
        title: "شرایط",
        terms: {
          title: "شرایط",
          caption: "شرایط استفاده از خدمات",
        },
      },
      links: {
        title: "پیوندها",
        cashuSpace: {
          title: "Cashu.space",
          caption: "cashu.space",
        },
        github: {
          title: "Github",
          caption: "github.com/cashubtc",
        },
        telegram: {
          title: "تلگرام",
          caption: "t.me/CashuMe",
        },
        twitter: {
          title: "توییتر",
          caption: "{'@'}CashuBTC",
        },
        donate: {
          title: "حمایت مالی",
          caption: "حمایت از Cashu",
        },
      },
    },
    offline: {
      warning: {
        text: "آفلاین",
      },
    },
    reload: {
      warning: {
        text: "بارگذاری مجدد تا { countdown }",
      },
    },
    staging: {
      warning: {
        text: "نسخه‌ی آزمایشی (Staging): با دارایی واقعی استفاده نکنید!",
      },
    },
  },
  FullscreenHeader: {
    actions: {
      back: {
        label: "کیف پول",
      },
    },
  },
  Settings: {
    menu: {
      title: "تنظیمات",
      backup: {
        title: "پشتیبان‌گیری و بازیابی",
        caption: "عبارت بازیابی و بازیابی ای‌کش",
      },
      lightning_address: {
        title: "آدرس لایتنینگ",
        caption: "دریافت پرداخت در آدرس لایتنینگ شما",
      },
      nostr: {
        title: "Nostr",
        caption: "کلیدها، رله‌ها و شبکه‌ی اعتماد",
      },
      payment_requests: {
        title: "درخواست‌های پرداخت",
        caption: "دریافت پرداخت ای‌کش از طریق Nostr",
      },
      nwc: {
        title: "Nostr Wallet Connect",
        caption: "استفاده از کیف پول در اپ‌های دیگر",
      },
      hardware: {
        title: "سخت‌افزار",
        caption: "تنظیمات کارت NFC",
      },
      p2pk: {
        title: "P2PK",
        caption: "دریافت ای‌کش قفل‌شده به کلیدهای شما",
      },
      privacy: {
        title: "حریم خصوصی",
        caption: "بررسی‌های شبکه و قیمت بیت‌کوین",
      },
      experimental: {
        title: "آزمایشی",
        caption: "امکانات جدید را زودتر امتحان کنید",
      },
      appearance: {
        title: "ظاهر",
        caption: "پوسته، صفحه‌کلید و نماد بیت‌کوین",
      },
      language: {
        title: "زبان",
        caption: "زبان خود را انتخاب کنید",
      },
      advanced: {
        title: "پیشرفته",
        caption: "ابزارهای توسعه‌دهنده و بازنشانی کیف پول",
      },
      about: {
        title: "درباره",
        caption: "شرایط و پیوندها",
      },
    },
    language: {
      title: "زبان",
      description: "لطفاً زبان دلخواه خود را از فهرست زیر انتخاب کنید.",
    },
    sections: {
      backup_restore: "پشتیبان‌گیری و بازیابی",
      lightning_address: "آدرس لایتنینگ",
      nostr_keys: "کلیدهای NOSTR",
      nostr: {
        title: "NOSTR",
        relays: {
          expand_label: "برای ویرایش رله‌ها کلیک کنید",
          add: {
            title: "افزودن رله",
            description:
              "کیف پول شما از این رله‌ها برای کارهای Nostr مانند درخواست‌های پرداخت، Nostr Wallet Connect و پشتیبان‌گیری استفاده می‌کند.",
          },
          list: {
            title: "رله‌ها",
            description: "کیف پول شما به این رله‌ها وصل می‌شود.",
            copy_tooltip: "کپی رله",
            remove_tooltip: "حذف رله",
          },
        },
      },
      payment_requests: "درخواست‌های پرداخت",
      nostr_wallet_connect: "NOSTR WALLET CONNECT",
      hardware_features: "امکانات سخت‌افزاری",
      p2pk_features: "امکانات P2PK",
      privacy: "حریم خصوصی",
      experimental: "آزمایشی",
      appearance: "ظاهر",
    },
    backup_restore: {
      backup_seed: {
        title: "پشتیبان‌گیری از عبارت بازیابی",
        description:
          "با عبارت بازیابی می‌توانید کیف پول خود را بازیابی کنید. آن را امن و خصوصی نگه دارید.",
        seed_phrase_label: "عبارت بازیابی",
      },
      restore_ecash: {
        title: "بازیابی ای‌کش",
        description:
          "راهنمای بازیابی به شما امکان می‌دهد ای‌کش ازدست‌رفته را از یک عبارت بازیابی (mnemonic) بازگردانید. عبارت بازیابی کیف پول فعلی شما تغییری نمی‌کند؛ راهنما فقط اجازه می‌دهد ای‌کش را از یک عبارت بازیابی دیگر بازیابی کنید.",
        button: "بازیابی",
      },
    },
    lightning_address: {
      title: "آدرس لایتنینگ",
      description: "دریافت پرداخت در آدرس لایتنینگ شما.",
      enable: {
        toggle: "فعال‌سازی",
        description: "آدرس لایتنینگ با npub.cash",
      },
      address: {
        copy_tooltip: "کپی آدرس لایتنینگ",
      },
      show_on_receive: {
        toggle: "نمایش هنگام دریافت",
        description: "نمایش آدرس و کد QR.",
      },
      automatic_claim: {
        toggle: "دریافت خودکار",
        description: "پرداخت‌های ورودی را خودکار دریافت کن.",
      },
      mint: {
        label: "مینت npub.cash",
        choose_title: "انتخاب مینت برای npub.cash",
        choose_placeholder: "یک مینت انتخاب کنید...",
      },
    },
    nostr_keys: {
      title: "کلیدهای Nostr شما",
      description: "آدرس لایتنینگ شما از روی کلیدهای Nostr شما تعیین می‌شود.",
      wallet_seed: {
        title: "عبارت بازیابی کیف پول",
        description: "ساخت جفت‌کلید Nostr از عبارت بازیابی کیف پول",
        copy_nsec: "کپی nsec",
      },
      nsec_bunker: {
        title: "Nsec Bunker",
        description: "استفاده از بانکر NIP-46",
        delete_tooltip: "حذف اتصال",
      },
      use_nsec: {
        title: "استفاده از nsec خودتان",
        description: "این روش خطرناک است و توصیه نمی‌شود",
        delete_tooltip: "حذف nsec",
      },
      signing_extension: {
        title: "افزونه‌ی امضا",
        description: "استفاده از افزونه‌ی امضای NIP-07",
        not_found: "هیچ افزونه‌ی امضای NIP-07 پیدا نشد",
      },
    },
    payment_requests: {
      title: "درخواست‌های پرداخت",
      description:
        "با درخواست‌های پرداخت می‌توانید از طریق Nostr پرداخت دریافت کنید. اگر این گزینه را فعال کنید، کیف پول شما در رله‌های Nostr شما مشترک می‌شود.",
      enable_toggle: "فعال‌سازی درخواست‌های پرداخت",
      claim_automatically: {
        toggle: "دریافت خودکار",
        description: "پرداخت‌های ورودی را خودکار دریافت کن.",
      },
    },
    nostr_wallet_connect: {
      title: "Nostr Wallet Connect (NWC)",
      description: "با NWC کیف پول خود را از هر اپلیکیشن دیگری کنترل کنید.",
      enable_toggle: "فعال‌سازی NWC",
      payments_note:
        "NWC را فقط می‌توانید برای پرداخت از موجودی بیت‌کوین خود استفاده کنید. پرداخت‌ها از مینت فعال شما انجام می‌شود.",
      connection: {
        copy_tooltip: "کپی رشته‌ی اتصال",
        qr_tooltip: "نمایش کد QR",
        allowance_label: "سقف باقی‌مانده (sat)",
      },
    },
    hardware_features: {
      webnfc: {
        title: "WebNFC",
        description: "روش رمزگذاری برای نوشتن روی کارت‌های NFC را انتخاب کنید",
        text: {
          title: "متن",
          description: "ذخیره‌ی توکن به‌صورت متن ساده",
        },
        weburl: {
          title: "URL",
          description: "ذخیره‌ی URL این کیف پول همراه با توکن",
        },
        binary: {
          title: "باینری",
          description: "ذخیره‌ی توکن‌ها به‌صورت داده‌ی باینری",
        },
        quick_access: {
          toggle: "دسترسی سریع به NFC",
          description:
            "کارت‌های NFC را در منوی «دریافت ای‌کش» سریع اسکن کنید. این گزینه یک دکمه‌ی NFC به منوی «دریافت ای‌کش» اضافه می‌کند.",
        },
      },
    },
    p2pk_features: {
      title: "P2PK",
      description:
        "یک جفت‌کلید برای دریافت ای‌کش قفل‌شده با P2PK بسازید. هشدار: این قابلیت آزمایشی است. فقط با مبالغ کم استفاده کنید. اگر کلیدهای خصوصی خود را گم کنید، دیگر هیچ‌کس نمی‌تواند قفل ای‌کشی را که به آن‌ها قفل شده باز کند.",
      generate_button: "ساخت کلید",
      import_button: "وارد کردن nsec",
      quick_access: {
        toggle: "دسترسی سریع به قفل",
        description:
          "با این گزینه کلید قفل P2PK شما در منوی «دریافت ای‌کش» سریع نمایش داده می‌شود.",
      },
      keys_expansion: {
        label: "برای مرور {count} کلید کلیک کنید",
        used_badge: "استفاده‌شده",
      },
    },
    privacy: {
      title: "حریم خصوصی",
      description: "این تنظیمات روی حریم خصوصی شما اثر می‌گذارند.",
      check_incoming: {
        toggle: "بررسی اینویس ورودی",
        description:
          "اگر فعال باشد، کیف پول آخرین اینویس را در پس‌زمینه بررسی می‌کند. این کار پاسخ‌گویی کیف پول را بیشتر می‌کند، اما شناسایی (fingerprinting) را آسان‌تر می‌کند. می‌توانید اینویس‌های پرداخت‌نشده را دستی در زبانه‌ی «اینویس‌ها» بررسی کنید.",
      },
      check_startup: {
        toggle: "بررسی اینویس‌های در انتظار هنگام اجرا",
        description:
          "اگر فعال باشد، کیف پول هنگام اجرا اینویس‌های در انتظار را بررسی می‌کند.",
      },
      check_all: {
        toggle: "بررسی همه‌ی اینویس‌ها",
        description:
          "اگر فعال باشد، کیف پول تا دو هفته اینویس‌های پرداخت‌نشده را به‌طور دوره‌ای در پس‌زمینه بررسی می‌کند. این کار فعالیت آنلاین کیف پول را بیشتر و شناسایی (fingerprinting) را آسان‌تر می‌کند. می‌توانید اینویس‌های پرداخت‌نشده را دستی در زبانه‌ی «اینویس‌ها» بررسی کنید.",
      },
      check_sent: {
        toggle: "بررسی ای‌کش ارسال‌شده",
        description:
          "اگر فعال باشد، کیف پول با بررسی‌های دوره‌ای در پس‌زمینه تشخیص می‌دهد که توکن‌های ارسال‌شده دریافت شده‌اند یا نه. این کار فعالیت آنلاین کیف پول را بیشتر و شناسایی (fingerprinting) را آسان‌تر می‌کند.",
      },
      websockets: {
        toggle: "استفاده از WebSocket",
        description:
          "اگر فعال باشد، کیف پول از اتصال‌های WebSocket طولانی‌مدت برای دریافت به‌روزرسانی اینویس‌های پرداخت‌شده و توکن‌های خرج‌شده از مینت‌ها استفاده می‌کند. این کار پاسخ‌گویی کیف پول را بیشتر می‌کند، اما شناسایی (fingerprinting) را هم آسان‌تر می‌کند.",
      },
      bitcoin_price: {
        toggle: "دریافت نرخ ارز از Coinbase",
        description:
          "اگر فعال باشد، نرخ فعلی بیت‌کوین از coinbase.com دریافت می‌شود و معادل موجودی شما به ارز فیات نمایش داده می‌شود.",
        currency: {
          title: "ارز فیات",
          description: "ارز فیات را برای نمایش قیمت بیت‌کوین انتخاب کنید.",
        },
      },
    },
    experimental: {
      title: "آزمایشی",
      description: "این امکانات آزمایشی هستند.",
      receive_swaps: {
        toggle: "سواپ هنگام دریافت",
        badge: "بتا",
        description:
          "امکان سواپ ای‌کش دریافتی به مینت فعال شما در پنجره‌ی «دریافت ای‌کش».",
      },
      auto_paste: {
        toggle: "چسباندن خودکار ای‌کش",
        description:
          "وقتی «دریافت»، سپس «ای‌کش» و بعد «چسباندن» را می‌زنید، ای‌کش موجود در کلیپ‌بورد خودکار چسبانده می‌شود. چسباندن خودکار ممکن است در iOS باعث اشکال در رابط کاربری شود؛ اگر به مشکل خوردید، آن را خاموش کنید.",
      },
      auditor: {
        toggle: "فعال‌سازی ممیز (auditor)",
        badge: "بتا",
        description:
          "اگر فعال باشد، کیف پول اطلاعات ممیز را در پنجره‌ی جزئیات مینت نمایش می‌دهد. ممیز یک سرویس شخص ثالث است که قابلیت اطمینان مینت‌ها را پایش می‌کند.",
        url_label: "آدرس URL ممیز",
        api_url_label: "آدرس URL رابط API ممیز",
      },
      multinut: {
        toggle: "فعال‌سازی Multinut",
        description:
          "اگر فعال باشد، کیف پول با Multinut اینویس‌ها را هم‌زمان از چند مینت پرداخت می‌کند.",
      },
      nostr_mint_backup: {
        toggle: "پشتیبان‌گیری از فهرست مینت‌ها روی Nostr",
        description:
          "اگر فعال باشد، از فهرست مینت‌های شما با کلیدهای Nostr پیکربندی‌شده‌تان به‌طور خودکار روی رله‌های Nostr پشتیبان گرفته می‌شود. به این ترتیب می‌توانید فهرست مینت‌ها را روی دستگاه‌های دیگر بازیابی کنید.",
        notifications: {
          enabled: "پشتیبان‌گیری مینت روی Nostr فعال شد",
          disabled: "پشتیبان‌گیری مینت روی Nostr غیرفعال شد",
          failed: "فعال‌سازی پشتیبان‌گیری مینت روی Nostr ناموفق بود",
        },
      },
    },
    appearance: {
      keyboard: {
        title: "صفحه‌کلید روی صفحه",
        description: "برای وارد کردن مبلغ از صفحه‌کلید عددی استفاده شود.",
        toggle: "استفاده از صفحه‌کلید عددی",
        toggle_description:
          "اگر فعال باشد، برای وارد کردن مبلغ از صفحه‌کلید عددی استفاده می‌شود.",
      },
      theme: {
        title: "ظاهر",
        description: "ظاهر کیف پول خود را تغییر دهید.",
        tooltips: {
          mono: "mono",
          cyber: "cyber",
          freedom: "freedom",
          nostr: "nostr",
          bitcoin: "bitcoin",
          mint: "mint",
          nut: "nut",
          blu: "blu",
          flamingo: "flamingo",
        },
      },
      bip177: {
        title: "نماد بیت‌کوین",
        description: "استفاده از نماد ₿ به‌جای sat.",
        toggle: "استفاده از نماد ₿",
      },
    },
    web_of_trust: {
      title: "شبکه‌ی اعتماد",
      known_pubkeys: "کلیدهای عمومی شناخته‌شده: {wotCount}",
      continue_crawl: "ادامه‌ی پیمایش",
      crawl_odell: "پیمایش شبکه‌ی اعتماد ODELL",
      crawl_wot: "پیمایش شبکه‌ی اعتماد",
      pause: "توقف",
      reset: "بازنشانی",
      progress: "{crawlProcessed} / {crawlTotal}",
    },
    npub_cash: {
      copy_lightning_address: "کپی آدرس لایتنینگ",
    },
    multinut: {
      use_multinut: "استفاده از Multinut",
    },
    advanced: {
      title: "پیشرفته",
      developer: {
        title: "تنظیمات توسعه‌دهنده",
        description: "تنظیمات زیر برای توسعه و اشکال‌زدایی هستند.",
        new_seed: {
          button: "ساخت عبارت بازیابی جدید",
          description:
            "با این کار یک عبارت بازیابی جدید ساخته می‌شود. برای اینکه بتوانید موجودی خود را با عبارت بازیابی جدید بازیابی کنید، باید کل موجودی را به خودتان ارسال کنید.",
          confirm_question:
            "آیا مطمئن هستید که می‌خواهید عبارت بازیابی جدید بسازید؟",
          cancel: "لغو",
          confirm: "تأیید",
        },
        remove_spent: {
          button: "حذف پروف‌های خرج‌شده",
          description:
            "بررسی می‌کند که توکن‌های ای‌کش مینت‌های فعال شما خرج شده‌اند یا نه و موارد خرج‌شده را از کیف پول حذف می‌کند. فقط زمانی از این گزینه استفاده کنید که کیف پول شما گیر کرده باشد.",
        },
        debug_console: {
          button: "نمایش/پنهان کردن کنسول اشکال‌زدایی",
          description:
            "ترمینال اشکال‌زدایی جاوااسکریپت را باز می‌کند. هرگز چیزی را که نمی‌فهمید در این ترمینال نچسبانید. ممکن است یک سارق سعی کند شما را فریب دهد تا کد مخرب را اینجا بچسبانید.",
        },
        export_proofs: {
          button: "خروجی گرفتن از پروف‌های فعال",
          description:
            "کل موجودی شما از مینت فعال را به‌صورت یک توکن Cashu در کلیپ‌بورد کپی می‌کند. این کار فقط توکن‌های مینت و واحد انتخاب‌شده را خروجی می‌گیرد. برای خروجی کامل، مینت و واحد دیگری انتخاب کنید و دوباره خروجی بگیرید.",
        },
        keyset_counters: {
          title: "افزایش شمارنده‌های کی‌ست",
          description:
            "روی شناسه‌ی کی‌ست کلیک کنید تا شمارنده‌های مسیر استخراج (derivation path) برای کی‌ست‌های کیف پول شما افزایش یابد. اگر خطای «outputs have already been signed» را می‌بینید، این گزینه به کارتان می‌آید.",
          counter: "شمارنده: {count}",
        },
        unset_reserved: {
          button: "آزاد کردن همه‌ی توکن‌های رزروشده",
          description:
            "این کیف پول ای‌کش خروجیِ در انتظار را به‌عنوان رزروشده علامت می‌زند (و آن را از موجودی کم می‌کند) تا از تلاش برای خرج دوباره جلوگیری شود. این دکمه همه‌ی توکن‌های رزروشده را آزاد می‌کند تا دوباره قابل استفاده باشند. اگر این کار را انجام دهید، ممکن است کیف پول شما پروف‌های خرج‌شده داشته باشد. برای پاک کردن آن‌ها دکمه‌ی «حذف پروف‌های خرج‌شده» را بزنید.",
        },
        show_onboarding: {
          button: "نمایش راهنمای شروع",
          description: "صفحه‌ی راهنمای شروع را دوباره نمایش بده.",
        },
        reset_wallet: {
          button: "بازنشانی داده‌های کیف پول",
          description:
            "داده‌های کیف پول را بازنشانی کنید. هشدار: این کار همه‌چیز را پاک می‌کند! حتماً اول پشتیبان بگیرید.",
          confirm_question:
            "آیا مطمئن هستید که می‌خواهید داده‌های کیف پول را پاک کنید؟",
          cancel: "لغو",
          confirm: "حذف کیف پول",
        },
        export_wallet: {
          button: "خروجی گرفتن از داده‌های کیف پول",
          description:
            "یک فایل از داده‌های کیف پول خود دانلود کنید. می‌توانید کیف پول را از این فایل در صفحه‌ی خوش‌آمد یک کیف پول جدید بازیابی کنید. اگر بعد از خروجی گرفتن همچنان از کیف پول استفاده کنید، این فایل به‌روز نخواهد بود.",
        },
        import_wallet: {
          button: "وارد کردن فایل پشتیبان کیف پول",
          description:
            "کیف پول خود را از فایل پشتیبانی که قبلاً خروجی گرفته‌اید بازیابی کنید. این کار داده‌های فعلی کیف پول را با فایل پشتیبان جایگزین می‌کند.",
          confirm_question:
            "آیا مطمئن هستید که می‌خواهید داده‌های کیف پول را بازیابی کنید؟",
          cancel: "لغو",
          confirm: "وارد کردن فایل پشتیبان کیف پول",
        },
      },
    },
  },
  NoMintWarnBanner: {
    title: "به یک مینت بپیوندید",
    subtitle:
      "هنوز به هیچ مینت Cashu نپیوسته‌اید. برای شروع، یک آدرس URL مینت در تنظیمات اضافه کنید یا از یک مینت جدید ای‌کش دریافت کنید.",
    actions: {
      add_mint: {
        label: "@:global.actions.add_mint.label",
      },
      receive: {
        label: "دریافت ای‌کش",
      },
    },
  },
  WalletPage: {
    actions: {
      send: {
        label: "@:global.actions.send.label",
      },
      receive: {
        label: "@:global.actions.receive.label",
      },
    },
    tabs: {
      history: {
        label: "تاریخچه",
      },
      invoices: {
        label: "اینویس‌ها",
      },
      mints: {
        label: "مینت‌ها",
      },
    },
    install: {
      text: "نصب",
      tooltip: "نصب Cashu",
    },
  },
  AlreadyRunning: {
    title: "نه!",
    text: "یک زبانه‌ی دیگر در حال اجراست. این زبانه را ببندید و دوباره تلاش کنید.",
    actions: {
      retry: {
        label: "تلاش دوباره",
      },
    },
  },
  ErrorNotFound: {
    title: "404",
    text: "اوه! اینجا چیزی نیست…",
    actions: {
      home: {
        label: "بازگشت به صفحه‌ی اصلی",
      },
    },
  },
  BalanceView: {
    mintUrl: {
      label: "مینت",
    },
    mintBalance: {
      label: "موجودی",
    },
    mintError: {
      label: "خطای مینت",
    },
    pending: {
      label: "در انتظار",
      tooltip: "بررسی همه‌ی توکن‌های در انتظار",
    },
  },
  WelcomePage: {
    actions: {
      previous: {
        label: "قبلی",
      },
      next: {
        label: "بعدی",
      },
    },
  },
  WelcomeSlide1: {
    title: "به Cashu خوش آمدید",
    text: "Cashu.me یک کیف پول بیت‌کوین رایگان و متن‌باز است که با ای‌کش دارایی شما را امن و خصوصی نگه می‌دارد.",
    actions: {
      more: {
        label: "برای اطلاعات بیشتر کلیک کنید",
      },
    },
    p1: {
      text: "Cashu یک پروتکل ای‌کش رایگان و متن‌باز برای بیت‌کوین است. می‌توانید در { link } درباره‌ی آن بیشتر بدانید.",
      link: {
        text: "cashu.space",
      },
    },
    p2: {
      text: "این کیف پول به هیچ مینتی وابسته نیست. برای استفاده از این کیف پول باید به یک یا چند مینت Cashu که به آن‌ها اعتماد دارید وصل شوید.",
    },
    p3: {
      text: "این کیف پول ای‌کشی را نگه می‌دارد که فقط شما به آن دسترسی دارید. اگر داده‌های مرورگر را بدون پشتیبان‌گیری از عبارت بازیابی پاک کنید، توکن‌های خود را از دست می‌دهید.",
    },
    p4: {
      text: "این کیف پول در نسخه‌ی بتا است. ما هیچ مسئولیتی در قبال ازدست‌رفتن دسترسی افراد به دارایی‌شان نداریم. با مسئولیت خودتان استفاده کنید! این کد متن‌باز است و تحت مجوز MIT منتشر شده است.",
    },
  },
  WelcomeSlide2: {
    title: "نصب PWA",
    alt: {
      pwa_example: "نمونه‌ی نصب PWA",
    },
    installing: "در حال نصب…",
    instruction: {
      intro: {
        text: "برای بهترین تجربه، این کیف پول را در مرورگر اصلی دستگاه خود باز کنید و آن را به‌عنوان یک وب‌اپ پیش‌رونده (PWA) نصب کنید.",
      },
      android: {
        title: "Android (Chrome)",
        step1: {
          item: "۱. { icon } { text }",
          text: "منو را بزنید (بالا سمت راست)",
        },
        step2: {
          item: "۲. { icon } { text }",
          text: "{ buttonText } را بزنید",
          buttonText: "@:AndroidPWAPrompt.buttonText",
        },
      },
      ios: {
        title: "iOS (Safari)",
        step1: {
          item: "۱. { icon } { text }",
          text: "دکمه‌ی اشتراک‌گذاری را بزنید (پایین)",
        },
        step2: {
          item: "۲. { icon } { text }",
          text: "{ buttonText } را بزنید",
          buttonText: "@:iOSPWAPrompt.buttonText",
        },
      },
      outro: {
        text: "پس از نصب این اپ روی دستگاه، این پنجره‌ی مرورگر را ببندید و از اپ در صفحه‌ی اصلی استفاده کنید.",
      },
    },
    pwa: {
      success: {
        title: "انجام شد!",
        text: "شما Cashu را به‌صورت PWA اجرا می‌کنید. هر پنجره‌ی مرورگر باز دیگری را ببندید و از اپ در صفحه‌ی اصلی استفاده کنید.",
        nextSteps:
          "اکنون می‌توانید این زبانه‌ی مرورگر را ببندید و اپ را از صفحه‌ی اصلی باز کنید.",
      },
    },
  },
  iOSPWAPrompt: {
    text: "{ icon } را بزنید و سپس { buttonText }",
    buttonText: "افزودن به صفحه‌ی اصلی",
  },
  AndroidPWAPrompt: {
    text: "{ icon } را بزنید و سپس { buttonText }",
    buttonText: "افزودن به صفحه‌ی اصلی",
  },
  WelcomeSlide3: {
    title: "عبارت بازیابی شما",
    text: "عبارت بازیابی خود را در یک مدیر رمز عبور یا روی کاغذ نگه دارید. اگر دسترسی به این دستگاه را از دست بدهید، عبارت بازیابی تنها راه بازگرداندن دارایی شماست.",
    inputs: {
      seed_phrase: {
        label: "عبارت بازیابی",
        caption: "عبارت بازیابی خود را می‌توانید در تنظیمات ببینید.",
      },
      checkbox: {
        label: "آن را یادداشت کرده‌ام",
      },
    },
  },
  WelcomeSlide4: {
    title: "شرایط",
    actions: {
      more: {
        label: "مطالعه‌ی شرایط استفاده از خدمات",
      },
    },
    inputs: {
      checkbox: {
        label: "این شرایط و ضوابط را خوانده‌ام و می‌پذیرم",
      },
    },
  },
  WelcomeSlideChoice: {
    title: "راه‌اندازی کیف پول",
    text: "می‌خواهید از یک عبارت بازیابی، کیف پول را بازیابی کنید یا یک کیف پول جدید بسازید؟",
    options: {
      new: {
        title: "ساخت کیف پول جدید",
        subtitle: "یک عبارت بازیابی جدید بسازید و مینت اضافه کنید.",
      },
      recover: {
        title: "بازیابی کیف پول",
        subtitle:
          "عبارت بازیابی خود را وارد کنید و مینت‌ها و ای‌کش را بازیابی کنید.",
      },
    },
  },
  WelcomeMintSetup: {
    title: "افزودن مینت‌ها",
    text: "مینت‌ها سرورهایی هستند که در ارسال و دریافت ای‌کش به شما کمک می‌کنند. یکی از مینت‌های پیداشده را انتخاب کنید یا دستی اضافه کنید. می‌توانید این مرحله را رد کنید و بعداً مینت اضافه کنید.",
    sections: {
      your_mints: "مینت‌های شما",
    },
    restoring: "در حال بازیابی مینت‌ها…",
    placeholder: {
      mint_url: "https://",
    },
  },
  WelcomeRecoverSeed: {
    title: "عبارت بازیابی خود را وارد کنید",
    text: "برای بازیابی، عبارت بازیابی ۱۲ کلمه‌ای خود را بچسبانید یا تایپ کنید.",
    inputs: {
      word: "کلمه‌ی { index }",
    },
    actions: {
      paste_all: "چسباندن همه",
    },
    disclaimer:
      "عبارت بازیابی شما فقط به‌صورت محلی برای استخراج کلیدهای کیف پول استفاده می‌شود.",
  },
  WelcomeRestoreEcash: {
    title: "بازیابی ای‌کش",
    text: "مینت‌های پیکربندی‌شده را برای پروف‌های خرج‌نشده جست‌وجو کنید و آن‌ها را به کیف پول اضافه کنید.",
  },
  MintRatings: {
    title: "نظرات درباره‌ی مینت",
    reviews: "نظر",
    ratings: "امتیازها",
    no_reviews: "نظری پیدا نشد",
    your_review: "نظر شما",
    no_reviews_to_display: "نظری برای نمایش وجود ندارد.",
    no_rating: "بدون امتیاز",
    out_of: "از",
    rows: "نظرات",
    sort: "مرتب‌سازی",
    sort_options: {
      newest: "جدیدترین",
      oldest: "قدیمی‌ترین",
      highest: "بیشترین امتیاز",
      lowest: "کمترین امتیاز",
    },
    actions: {
      write_review: "نوشتن نظر",
    },
    empty_state_subtitle:
      "با ثبت نظر کمک کنید. تجربه‌ی خود از این مینت را به اشتراک بگذارید و با نوشتن نظر به دیگران کمک کنید.",
  },
  CreateMintReview: {
    title: "ثبت نظر درباره‌ی مینت",
    publishing_as: "انتشار با نام",
    inputs: {
      rating: { label: "امتیاز" },
      review: { label: "نظر (اختیاری)" },
    },
    actions: {
      publish: { label: "ثبت نظر", in_progress: "در حال ثبت…" },
    },
  },
  RestoreView: {
    seed_phrase: {
      label: "بازیابی از عبارت بازیابی",
      caption:
        "برای بازیابی کیف پول، عبارت بازیابی خود را وارد کنید. پیش از بازیابی، مطمئن شوید همه‌ی مینت‌هایی را که قبلاً استفاده کرده‌اید اضافه کرده‌اید.",
      inputs: {
        seed_phrase: {
          label: "عبارت بازیابی",
          caption: "عبارت بازیابی خود را می‌توانید در تنظیمات ببینید.",
        },
      },
    },
    information: {
      label: "اطلاعات",
      caption:
        "راهنما فقط ای‌کش را از یک عبارت بازیابی دیگر بازیابی می‌کند؛ نمی‌توانید از این عبارت بازیابی استفاده کنید یا عبارت بازیابی کیف پولی را که اکنون استفاده می‌کنید تغییر دهید. یعنی ای‌کش بازیابی‌شده تا زمانی که یک بار آن را به خودتان ارسال نکنید، با عبارت بازیابی فعلی شما محافظت نمی‌شود.",
    },
    restore_mints: {
      label: "بازیابی مینت‌ها",
      caption:
        "مینتی را که می‌خواهید بازیابی شود انتخاب کنید. می‌توانید در صفحه‌ی اصلی، بخش «مینت‌ها»، مینت‌های بیشتری اضافه کنید و اینجا بازیابی‌شان کنید.",
    },
    actions: {
      paste: {
        error: "خواندن محتوای کلیپ‌بورد ناموفق بود.",
      },
      validate: {
        error: "این عبارت، یک عبارت بازیابی معتبر BIP39 نیست.",
      },
      select_all: {
        label: "انتخاب همه",
      },
      deselect_all: {
        label: "لغو انتخاب همه",
      },
      restore: {
        label: "بازیابی",
        in_progress: "در حال بازیابی مینت …",
        error: "خطا در بازیابی مینت: { error }",
      },
      restore_all_mints: {
        label: "بازیابی همه‌ی مینت‌ها",
        in_progress: "در حال بازیابی مینت { index } از { length } …",
        success: "بازیابی با موفقیت انجام شد",
        error: "خطا در بازیابی مینت‌ها: { error }",
      },
      restore_selected_mints: {
        label: "بازیابی مینت‌های انتخاب‌شده ({count})",
        in_progress: "در حال بازیابی مینت { index } از { length } …",
        success: "{count} مینت با موفقیت بازیابی شد",
        error: "خطا در بازیابی مینت‌های انتخاب‌شده: { error }",
      },
    },
    nostr_mints: {
      label: "بازیابی مینت‌ها از Nostr",
      caption:
        "با عبارت بازیابی خود، پشتیبان‌های مینت ذخیره‌شده روی رله‌های Nostr را جست‌وجو کنید. این کار به شما کمک می‌کند مینت‌هایی را که قبلاً استفاده کرده‌اید پیدا کنید.",
      search_button: "جست‌وجوی پشتیبان‌های مینت",
      select_all: "انتخاب همه",
      deselect_all: "لغو انتخاب همه",
      backed_up: "پشتیبان گرفته شده",
      already_added: "قبلاً اضافه شده",
      add_selected: "افزودن انتخاب‌شده‌ها ({count})",
      no_backups_found: "هیچ پشتیبانی از مینت پیدا نشد",
      no_backups_hint:
        "مطمئن شوید پشتیبان‌گیری مینت روی Nostr در تنظیمات فعال است تا از فهرست مینت‌های شما خودکار پشتیبان گرفته شود.",
      invalid_mnemonic:
        "لطفاً پیش از جست‌وجو، یک عبارت بازیابی معتبر وارد کنید.",
      search_error: "جست‌وجوی پشتیبان‌های مینت ناموفق بود.",
      add_error: "افزودن مینت‌های انتخاب‌شده ناموفق بود.",
    },
  },
  MintSettings: {
    add: {
      title: "افزودن مینت",
      description:
        "آدرس URL یک مینت Cashu را وارد کنید تا به آن وصل شوید. این کیف پول به هیچ مینتی وابسته نیست.",
      inputs: {
        nickname: {
          placeholder: "نام مستعار (مثلاً Testnet)",
        },
      },
      actions: {
        add_mint: {
          label: "@:global.actions.add_mint.label",
          error_invalid_url: "آدرس URL نامعتبر است",
        },
        scan: {
          label: "اسکن کد QR",
        },
      },
    },
    discover: {
      title: "یافتن مینت‌ها",
      overline: "یافتن",
      caption:
        "مینت‌هایی را پیدا کنید که کاربران دیگر در Nostr پیشنهاد داده‌اند.",
      actions: {
        discover: {
          label: "یافتن مینت‌ها",
          in_progress: "در حال بارگذاری…",
          error_no_mints: "مینتی پیدا نشد",
          success: "{ length } مینت پیدا شد",
        },
      },
      recommendations: {
        overline: "{ length } مینت پیدا شد",
        caption:
          "این مینت‌ها را کاربران دیگر Nostr پیشنهاد داده‌اند. پیش از استفاده از هر مینت، احتیاط کنید و خودتان تحقیق کنید.",
        actions: {
          browse: {
            label: "برای مرور مینت‌ها کلیک کنید",
          },
        },
      },
    },
    swap: {
      title: "سواپ",
      overline: "سواپ بین چند مینت",
      actions: {
        receove_to_trusted_mint: {
          label: "دریافت در مینت مورد اعتماد",
        },
        swap: {
          label: "@:global.actions.swap.label",
          in_progress: "@:MintSettings.swap.actions.swap.label",
        },
      },
      caption:
        "سواپ دارایی بین مینت‌ها از طریق لایتنینگ. توجه: برای کارمزدهای احتمالی لایتنینگ جا بگذارید. اگر پرداخت ورودی موفق نشد، اینویس را دستی بررسی کنید.",
      inputs: {
        from: {
          label: "از",
        },
        to: {
          label: "به",
        },
        amount: {
          label: "مبلغ ({ ticker })",
        },
      },
    },
    error_badge: "خطا",
    reviews_text: "نظر",
    no_reviews_yet: "هنوز نظری ثبت نشده",
    discover_mints_button: "یافتن مینت‌ها",
  },
  QrcodeReader: {
    progress: {
      text: "{ percentage }{ addon }",
      percentage: "{ percentage }%",
      keep_scanning_text: " - به اسکن ادامه دهید",
    },
    errors: {
      camera_permission:
        "دسترسی به دوربین رد شد. برای اسکن کدهای QR، در تنظیمات مرورگر یا دستگاه اجازه‌ی دسترسی به دوربین را بدهید.",
      camera_not_found: "دوربینی روی این دستگاه پیدا نشد.",
      camera_unavailable: "راه‌اندازی دوربین ممکن نشد.",
    },
    actions: {
      paste: {
        label: "@:global.actions.paste.label",
      },
      close: {
        label: "@:global.actions.close.label",
      },
    },
  },
  InvoiceDetailDialog: {
    title: "دریافت با لایتنینگ",
    create_invoice_title: "ساخت اینویس",
    inputs: {
      amount: {
        label: "مبلغ ({ ticker }) *",
      },
    },
    actions: {
      close: {
        label: "@:global.actions.close.label",
      },
      create: {
        label: "ساخت اینویس",
        label_blocked: "در حال ساخت اینویس…",
        in_progress: "در حال ساخت",
      },
    },
    invoice: {
      caption: "اینویس لایتنینگ",
      status_paid_text: "پرداخت شد!",
      actions: {
        close: {
          label: "@:global.actions.close.label",
        },
        copy: {
          label: "@:global.actions.copy.label",
        },
      },
    },
  },
  SendDialog: {
    title: "ارسال",
    actions: {
      ecash: {
        label: "ای‌کش",
        error_no_mints: "هیچ مینتی در دسترس نیست",
      },
      lightning: {
        label: "لایتنینگ",
        error_no_mints: "هیچ مینتی در دسترس نیست",
      },
    },
  },
  SendTokenDialog: {
    title: "ارسال ای‌کش",
    title_ecash_text: "ای‌کش",
    badge_offline_text: "آفلاین",
    inputs: {
      amount: {
        label: "مبلغ ({ ticker }) *",
        invalid_too_much_error_text: "بیش از حد",
      },
      p2pk_pubkey: {
        label: "کلید عمومی گیرنده",
        label_invalid: "کلید عمومی گیرنده",
      },
    },
    actions: {
      close: {
        label: "@:global.actions.close.label",
      },
      close_card_scanner: {
        label: "@:global.actions.close.label",
      },
      copy_emoji: {
        label: "🥜",
        tooltip_text: "کپی ایموجی",
      },
      copy_tokens: {
        label: "@:global.actions.copy.label",
      },
      copy_link: {
        tooltip_text: "کپی لینک",
      },
      share: {
        tooltip_text: "اشتراک‌گذاری ای‌کش",
      },
      lock: {
        label: "@:global.actions.lock.label",
      },
      paste_p2pk_pubkey: {
        tooltip_text: "@:global.actions.paste.label",
      },
      pay: {
        label: "@:global.actions.pay.label",
      },
      send: {
        label: "@:global.actions.send.label",
        in_progress: "در حال ارسال…",
      },
      delete: {
        tooltip_text: "حذف از تاریخچه",
      },
      write_tokens_to_card: {
        tooltips: {
          ndef_supported_text: "نوشتن روی کارت NFC",
          ndef_unsupported_text: "NDEF پشتیبانی نمی‌شود",
        },
      },
    },
    errors: {
      amount_required: "اول یک مبلغ وارد کنید.",
      serialization_failed: "آماده‌سازی توکن ای‌کش ممکن نشد.",
      mint_not_allowed_by_request:
        "مینت انتخاب‌شده در این درخواست پرداخت پذیرفته نمی‌شود.",
      unit_not_matching_request:
        "این درخواست پرداخت باید با {unit} پرداخت شود.",
      mint_lacks_request_methods:
        "مینت انتخاب‌شده از روش‌های پرداختی که این درخواست نیاز دارد پشتیبانی نمی‌کند.",
    },
    payment_request: {
      method_fee: "به‌علاوه‌ی {fee} کارمزد برای پرداخت از این مینت",
    },
  },
  SendPaymentRequest: {
    actions: {
      pay: {
        label: "پرداخت",
      },
      pay_via: {
        label: "پرداخت از طریق {transport}",
      },
    },
    info: {
      pay_to: "پرداخت به {target}",
      invalid_url: "آدرس URL نامعتبر است",
    },
  },
  PaymentRequestInfo: {
    title_with_transport: "درخواست پرداخت از طریق {transport}",
    title: "درخواست پرداخت",
    subtitle: "پرداخت به {target}",
    subtitle_fallback: "درخواست پرداخت",
    invalid_url: "آدرس URL نامعتبر است",
  },
  ReceiveDialog: {
    title: "دریافت",
    actions: {
      ecash: {
        label: "ای‌کش",
        error_no_mints: "هیچ مینتی در دسترس نیست",
      },
      lightning: {
        label: "لایتنینگ",
        error_no_mints: "برای دریافت با لایتنینگ باید به یک مینت وصل شوید",
      },
    },
  },
  ReceiveEcashDrawer: {
    title: "دریافت ای‌کش",
    actions: {
      paste: {
        label: "@:global.actions.paste.label",
      },
      scan: {
        label: "@:global.actions.scan.label",
      },
      request: {
        label: "درخواست",
      },
      lock: {
        label: "@:global.actions.lock.label",
      },
      nfc: {
        label: "NFC",
        scanning_text: "در حال اسکن…",
      },
    },
  },
  ReceiveTokenDialog: {
    title: "دریافت ای‌کش",
    title_ecash_text: "ای‌کش",
    inputs: {
      tokens_base64: {
        label: "توکن Cashu را بچسبانید",
      },
    },
    errors: {
      invalid_token: {
        label: "توکن نامعتبر است",
      },
      p2pk_lock_mismatch: {
        label:
          "دریافت ممکن نیست. قفل P2PK این توکن با کلید عمومی شما مطابقت ندارد.",
      },
    },
    unknown_mint_info_text:
      "مینت ناشناخته. پس از دریافت این توکن، این مینت اضافه می‌شود.",
    swap_section: {
      title: "سواپ",
      source_label: "از",
      destination_label: "به",
      fee_info: "این سواپ کارمزد شبکه‌ی لایتنینگ دارد.",
    },
    actions: {
      paste: {
        label: "@:global.actions.paste.label",
      },
      close: {
        label: "@:global.actions.close.label",
      },
      scan: {
        label: "@:global.actions.scan.label",
      },
      receive: {
        label: "@:global.actions.receive.label",
        label_known_mint: "@:ReceiveTokenDialog.actions.receive.label",
        label_adding_mint: "در حال افزودن مینت…",
      },
      swap: {
        label: "دریافت در مینت مورد اعتماد",
        tooltip_text: "سواپ به یک مینت مورد اعتماد",
        caption: "سواپ { value }",
        processing: "در حال انجام سواپ...",
        failed: "سواپ ناموفق بود",
      },
      cancel_swap: {
        label: "@:global.actions.cancel.label",
        tooltip_text: "لغو سواپ",
      },
      confirm_swap: {
        label: "@:ReceiveTokenDialog.actions.swap.label",
        tooltip_text: "@:ReceiveTokenDialog.actions.swap.tooltip_text",
        in_progress: "@:ReceiveTokenDialog.actions.confirm_swap.label",
      },
      receive_to_selected_mint: {
        label: "دریافت در مینت انتخاب‌شده",
      },
      later: {
        label: "دریافت در زمان دیگر",
        tooltip_text: "افزودن به تاریخچه برای دریافت در زمان دیگر",
        already_in_history_success_text: "این ای‌کش از قبل در تاریخچه هست",
        added_to_history_success_text: "ای‌کش به تاریخچه اضافه شد",
      },
      nfc: {
        label: "NFC",
        tooltips: {
          ndef_supported_text: "خواندن از کارت NFC",
          ndef_unsupported_text: "NDEF پشتیبانی نمی‌شود",
        },
      },
    },
  },
  P2PKDialog: {
    p2pk: {
      caption: "کلید P2PK",
      description: "دریافت ای‌کش قفل‌شده به این کلید",
      used_warning_text:
        "هشدار: این کلید قبلاً استفاده شده است. برای حریم خصوصی بهتر، از یک کلید جدید استفاده کنید.",
    },
    actions: {
      copy: {
        label: "@:global.actions.copy.label",
      },
      close: {
        label: "@:global.actions.close.label",
      },
      new_key: {
        label: "ساخت کلید جدید",
      },
    },
  },
  PaymentRequestDialog: {
    payment_request: {
      caption: "درخواست پرداخت",
      description: "دریافت پرداخت از طریق Nostr",
    },
    received_total: "مجموع دریافتی",
    no_payments_yet: "هنوز پرداختی انجام نشده",
    actions: {
      copy: {
        label: "@:global.actions.copy.label",
      },
      close: {
        label: "@:global.actions.close.label",
      },
      new_request: {
        label: "درخواست جدید",
      },
      add_amount: {
        label: "افزودن مبلغ",
      },
      use_active_mint: {
        label: "هر مینتی",
      },
      delete: {
        label: "حذف",
      },
      cancel: {
        label: "@:global.actions.cancel.label",
      },
    },
    inputs: {
      amount: {
        placeholder: "مبلغ را وارد کنید",
      },
      description: {
        placeholder: "یک توضیح اضافه کنید",
      },
      lock: {
        label: "قفل به کلید من",
      },
    },
    delete_dialog: {
      title: "حذف درخواست",
      text: "این درخواست از فهرست حذف شود؟ پرداخت‌هایی که قبلاً دریافت شده‌اند در تاریخچه‌ی شما می‌مانند و پرداخت‌های بعدی به آن همچنان دریافت می‌شوند.",
    },
  },
  NumericKeyboard: {
    actions: {
      close: {
        label: "@:global.actions.close.label",
        closed_info_text:
          "صفحه‌کلید غیرفعال شد. می‌توانید آن را دوباره در تنظیمات فعال کنید.",
      },
      enter: {
        label: "@:global.actions.enter.label",
      },
    },
  },
  NWCDialog: {
    nwc: {
      caption: "Nostr Wallet Connect",
      description:
        "کیف پول خود را با NWC از راه دور کنترل کنید. برای اتصال کیف پول به یک اپ سازگار، روی کد QR بزنید.",
      warning_text:
        "هشدار: هر کسی که به این رشته‌ی اتصال دسترسی داشته باشد می‌تواند از کیف پول شما پرداخت انجام دهد. آن را با کسی به اشتراک نگذارید!",
    },
    actions: {
      copy: {
        label: "@:global.actions.copy.label",
      },
      close: {
        label: "@:global.actions.close.label",
      },
    },
  },
  MintMotdMessage: {
    title: "پیام مینت",
  },
  MintDetailsDialog: {
    contact: {
      title: "تماس",
    },
    details: {
      title: "جزئیات مینت",
      url: {
        label: "URL",
      },
      nuts: {
        label: "Nutها",
        actions: {
          show: {
            label: "مشاهده‌ی همه",
          },
          hide: {
            label: "پنهان کردن",
          },
        },
      },
      currency: {
        label: "ارز",
      },
      currencies: {
        label: "@:MintDetailsDialog.details.currency.label",
      },
      version: {
        label: "نسخه",
      },
    },
    actions: {
      title: "عملیات",
      copy_mint_url: {
        label: "کپی آدرس URL مینت",
      },
      delete: {
        label: "حذف مینت",
      },
      edit: {
        label: "ویرایش مینت",
      },
    },
  },
  ChooseMint: {
    title: "یک مینت انتخاب کنید",
    placeholder: "یک مینت انتخاب کنید",
    available_text: "موجود",
    sheet_title: "انتخاب مینت",
    badge_mint_error_text: "خطا",
    badge_option_mint_error_text: "@:ChooseMint.badge_mint_error_text",
  },
  HistoryTable: {
    empty_text: "هنوز تاریخچه‌ای وجود ندارد",
    row: {
      type_label: "ای‌کش",
      date_label: "{ value } پیش",
    },
    actions: {
      check_status: {
        tooltip_text: "بررسی وضعیت",
      },
      receive: {
        tooltip_text: "دریافت",
      },
      filter_pending: {
        label: "فقط موارد در انتظار",
      },
      show_all: {
        label: "نمایش همه",
      },
    },
    old_token_not_found_error_text: "توکن قدیمی پیدا نشد",
  },
  InvoiceTable: {
    empty_text: "هنوز اینویسی وجود ندارد",
    row: {
      type_label: "لایتنینگ",
      type_tooltip_text: "برای کپی کلیک کنید",
      date_label: "{ value } پیش",
    },
    actions: {
      check_status: {
        tooltip_text: "بررسی وضعیت",
      },
      filter_pending: {
        label: "فقط موارد در انتظار",
      },
      show_all: {
        label: "نمایش همه",
      },
    },
  },
  RemoveMintDialog: {
    title: "آیا مطمئن هستید که می‌خواهید این مینت را حذف کنید؟",
    nickname: {
      label: "نام مستعار",
    },
    balances: {
      label: "موجودی‌ها",
    },
    warning_text:
      "توجه: چون این کیف پول بسیار محتاط است، ای‌کش شما از این مینت واقعاً پاک نمی‌شود و روی دستگاه شما ذخیره می‌ماند. اگر بعداً دوباره این مینت را اضافه کنید، دوباره آن را خواهید دید.",
    inputs: {
      mint_url: {
        label: "@:global.inputs.mint_url.label",
      },
    },
    actions: {
      confirm: {
        label: "حذف مینت",
      },
      cancel: {
        label: "@:global.actions.cancel.label",
      },
    },
  },
  ParseInputComponent: {
    placeholder: {
      default: "توکن Cashu یا آدرس لایتنینگ",
      receive: "توکن Cashu",
      pay: "آدرس یا اینویس لایتنینگ",
    },
    qr_scanner: {
      title: "اسکن کد QR",
      description: "برای اسکن آدرس بزنید",
    },
    paste_button: {
      label: "@:global.actions.paste.label",
    },
  },
  PayInvoiceDialog: {
    input_data: {
      title: "پرداخت لایتنینگ",
      title_bolt12: "پرداخت لایتنینگ Bolt12",
      inputs: {
        invoice_data: {
          label: "اینویس یا آدرس لایتنینگ",
        },
      },
      actions: {
        close: {
          label: "@:global.actions.close.label",
        },
        enter: {
          label: "@:global.actions.enter.label",
        },
        paste: {
          label: "@:global.actions.paste.label",
        },
        scan: {
          label: "@:global.actions.scan.label",
        },
      },
    },
    lnurlpay: {
      amount_exact_label:
        "{ payee } مبلغ { value } { ticker } درخواست کرده است",
      amount_range_label:
        "{ payee } مبلغی{br}بین { min } و { max } { ticker } درخواست کرده است",
      sending_to_lightning_address: "در حال ارسال به { address }",
      inputs: {
        amount: {
          label: "مبلغ ({ ticker }) *",
        },
        comment: {
          label: "یادداشت (اختیاری)",
        },
      },
      actions: {
        close: {
          label: "@:global.actions.close.label",
        },
        send: {
          label: "@:global.actions.send.label",
        },
      },
    },
    invoice: {
      title: "پرداخت { value }",
      paying: "در حال پرداخت",
      paid: "پرداخت شد",
      fee: "کارمزد",
      memo: {
        label: "یادداشت",
      },
      processing_info_text: "در حال پردازش…",
      balance_too_low_warning_text: "موجودی کافی نیست",
      actions: {
        close: {
          label: "@:global.actions.close.label",
        },
        pay: {
          label: "پرداخت",
          in_progress: "@:PayInvoiceDialog.invoice.processing_info_text",
          waiting_for_wallet: "در انتظار کیف پول…",
          error: "خطا",
        },
      },
    },
  },
  EditMintDialog: {
    title: "ویرایش مینت",
    inputs: {
      nickname: {
        label: "نام مستعار",
      },
      mint_url: {
        label: "@:global.inputs.mint_url.label",
      },
    },
    actions: {
      cancel: {
        label: "@:global.actions.cancel.label",
      },
      update: {
        label: "@:global.actions.update.label",
      },
    },
  },
  AddMintDialog: {
    title: "به این مینت اعتماد دارید؟",
    description:
      "فقط در صورتی به این مینت بپیوندید که به آن اعتماد دارید. مینت‌ها ممکن است هر زمان فعالیت خود را متوقف کنند.",
    unreachable_error_text:
      "این مینت در دسترس نیست. آدرس URL و اتصال خود را بررسی کنید و دوباره تلاش کنید.",
    inputs: {
      mint_url: {
        label: "@:global.inputs.mint_url.label",
      },
    },
    actions: {
      cancel: {
        label: "@:global.actions.cancel.label",
      },
      add_mint: {
        label: "@:global.actions.add_mint.label",
        in_progress: "در حال افزودن مینت",
      },
    },
    audit_info: {
      label: "اطلاعات ممیزی",
      actions: {
        show: {
          label: "نمایش",
        },
        hide: {
          label: "پنهان کردن",
        },
      },
    },
  },
  restore: {
    mnemonic_error_text: "لطفاً عبارت بازیابی (mnemonic) را وارد کنید",
    restore_mint_error_text: "خطا در بازیابی مینت: { error }",
    prepare_info_text: "در حال آماده‌سازی فرایند بازیابی …",
    restored_proofs_for_keyset_info_text:
      "{ restoreCounter } پروف برای کی‌ست { keysetId } بازیابی شد",
    checking_proofs_for_keyset_info_text:
      "در حال بررسی پروف‌های { startIndex } تا { endIndex } برای کی‌ست { keysetId }",
    no_proofs_info_text: "هیچ پروفی برای بازیابی پیدا نشد",
    restored_amount_success_text: "{ amount } بازیابی شد",
  },
  swap: {
    in_progress_warning_text: "سواپ در حال انجام است",
    invalid_swap_data_error_text: "داده‌ی سواپ نامعتبر است",
    swap_error_text: "خطا در انجام سواپ",
  },
  TokenInformation: {
    fee: "کارمزد",
    unit: "واحد",
    fiat: "فیات",
    p2pk: "P2PK",
    locked: "قفل‌شده",
    locked_to_you: "قفل‌شده برای شما",
    mint: "مینت",
    memo: "یادداشت",
    payment_request: "درخواست پرداخت",
    nostr: "Nostr",
    token_copied: "توکن در کلیپ‌بورد کپی شد",
  },
};
