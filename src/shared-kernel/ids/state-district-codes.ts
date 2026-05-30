interface StateEntry {
  code: string;
  cities: Record<string, string>;
}

const STATE_DISTRICT_MAP: Record<string, StateEntry> = {
  "Tamil Nadu": {
    code: "TN",
    cities: {
      Chennai: "CHE",
      Coimbatore: "CBE",
      Madurai: "MDU",
      Salem: "SLM",
      Trichy: "TRY",
      Tirunelveli: "TVL",
      Tiruppur: "TPR",
      Vellore: "VLR",
      Erode: "ERD",
      Thoothukudi: "TUT",
    },
  },
  Karnataka: {
    code: "KA",
    cities: {
      Bengaluru: "BLR",
      Mysuru: "MYS",
      Hubli: "HBL",
      Mangaluru: "MNG",
      Belagavi: "BLG",
    },
  },
  Maharashtra: {
    code: "MH",
    cities: {
      Mumbai: "MUM",
      Pune: "PUN",
      Nagpur: "NGP",
      Aurangabad: "AUR",
      Nashik: "NSK",
    },
  },
  Delhi: {
    code: "DL",
    cities: {
      "New Delhi": "NDL",
      Delhi: "DEL",
    },
  },
  Telangana: {
    code: "TS",
    cities: {
      Hyderabad: "HYD",
      Warangal: "WGL",
      Karimnagar: "KRM",
    },
  },
  "Andhra Pradesh": {
    code: "AP",
    cities: {
      Visakhapatnam: "VSK",
      Vijayawada: "VJW",
      Guntur: "GNT",
    },
  },
  Kerala: {
    code: "KL",
    cities: {
      Thiruvananthapuram: "TVM",
      Kochi: "KCH",
      Kozhikode: "KZD",
      Thrissur: "TCR",
    },
  },
  Gujarat: {
    code: "GJ",
    cities: {
      Ahmedabad: "AMD",
      Surat: "SRT",
      Vadodara: "VAD",
      Rajkot: "RJK",
    },
  },
  Rajasthan: {
    code: "RJ",
    cities: {
      Jaipur: "JPR",
      Jodhpur: "JDP",
      Udaipur: "UDP",
      Kota: "KTA",
    },
  },
  "Uttar Pradesh": {
    code: "UP",
    cities: {
      Lucknow: "LKO",
      Kanpur: "KNP",
      Agra: "AGR",
      Varanasi: "VNS",
      Allahabad: "ALD",
    },
  },
  "West Bengal": {
    code: "WB",
    cities: {
      Kolkata: "KOL",
      Howrah: "HWR",
      Durgapur: "DGP",
    },
  },
  Punjab: {
    code: "PB",
    cities: {
      Chandigarh: "CDG",
      Ludhiana: "LDH",
      Amritsar: "AMR",
    },
  },
  Haryana: {
    code: "HR",
    cities: {
      Gurugram: "GGM",
      Faridabad: "FBD",
      Rohtak: "RTK",
    },
  },
  "Madhya Pradesh": {
    code: "MP",
    cities: {
      Bhopal: "BPL",
      Indore: "IND",
      Jabalpur: "JBP",
    },
  },
  Odisha: {
    code: "OD",
    cities: {
      Bhubaneswar: "BBS",
      Cuttack: "CTK",
    },
  },
  Assam: {
    code: "AS",
    cities: {
      Guwahati: "GUW",
      Silchar: "SLC",
    },
  },
  Jharkhand: {
    code: "JH",
    cities: {
      Ranchi: "RNC",
      Jamshedpur: "JSR",
    },
  },
  Bihar: {
    code: "BR",
    cities: {
      Patna: "PAT",
      Gaya: "GAY",
    },
  },
  Chhattisgarh: {
    code: "CG",
    cities: {
      Raipur: "RPR",
      Bilaspur: "BSP",
    },
  },
  Uttarakhand: {
    code: "UK",
    cities: {
      Dehradun: "DDN",
      Haridwar: "HRW",
    },
  },
  "Himachal Pradesh": {
    code: "HP",
    cities: {
      Shimla: "SML",
      Manali: "MNL",
    },
  },
  Goa: {
    code: "GA",
    cities: {
      Panaji: "PNJ",
      Margao: "MGO",
    },
  },
  Puducherry: {
    code: "PY",
    cities: {
      Puducherry: "PDY",
    },
  },
  Manipur: {
    code: "MN",
    cities: {
      Imphal: "IMP",
    },
  },
};

/** Strip spaces and non-alphanumeric characters, uppercase. */
function normalize(name: string): string {
  return name.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/**
 * Returns the two-letter state code for `stateName`.
 * Falls back to the first two uppercase alphanumeric characters of the normalized name,
 * padded with 'X' if the normalized name is shorter than 2 characters.
 */
export function resolveStateCode(stateName: string): string {
  const entry = STATE_DISTRICT_MAP[stateName];
  if (entry) return entry.code;

  const norm = normalize(stateName);
  const code = norm.length >= 2 ? norm.slice(0, 2) : (norm + "X").slice(0, 2);
  const result = code.padEnd(2, "X");
  console.warn(`[state-district-codes] Unknown state "${stateName}" — using fallback code "${result}"`);
  return result;
}

/**
 * Returns the three-letter district code for `cityName` within `stateName`.
 * Falls back to the first three uppercase alphanumeric characters of the normalized city name,
 * padded with 'X' if shorter than 3 characters.
 */
export function resolveDistrictCode(stateName: string, cityName: string): string {
  const entry = STATE_DISTRICT_MAP[stateName];
  if (entry) {
    const cityCode = entry.cities[cityName];
    if (cityCode) return cityCode;
  }

  const norm = normalize(cityName);
  const code = norm.length >= 3 ? norm.slice(0, 3) : norm.padEnd(3, "X");
  console.warn(`[state-district-codes] Unknown city "${cityName}" in state "${stateName}" — using fallback code "${code}"`);
  return code;
}
