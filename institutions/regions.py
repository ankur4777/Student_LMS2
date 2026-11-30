REGIONS = {
    "IN": ("India", "en-IN", "INR"),
    "AU": ("Australia", "en-AU", "AUD"),
    "CA": ("Canada", "en-CA", "CAD"),
    "US": ("United States", "en-US", "USD"),
    "GB": ("United Kingdom", "en-GB", "GBP"),
}


def organization_region(organization):
    code = getattr(organization, "region", "IN")
    if code not in REGIONS:
        code = "IN"
    name, locale, currency = REGIONS[code]
    return {"region": code, "country_name": name, "locale": locale,
            "display_currency": currency}
