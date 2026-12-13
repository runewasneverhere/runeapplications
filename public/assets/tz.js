(function () {
  const FALLBACK_ZONES = [
    'Africa/Cairo', 'Africa/Johannesburg', 'Africa/Lagos', 'Africa/Nairobi', 'America/Anchorage', 'America/Argentina/Buenos_Aires',
    'America/Bogota', 'America/Chicago', 'America/Denver', 'America/Halifax', 'America/Los_Angeles', 'America/Mexico_City',
    'America/New_York', 'America/Phoenix', 'America/Sao_Paulo', 'America/St_Johns', 'America/Toronto', 'America/Vancouver',
    'Asia/Bangkok', 'Asia/Dhaka', 'Asia/Dubai', 'Asia/Hong_Kong', 'Asia/Jakarta', 'Asia/Karachi', 'Asia/Kolkata', 'Asia/Manila',
    'Asia/Seoul', 'Asia/Shanghai', 'Asia/Singapore', 'Asia/Tehran', 'Asia/Tokyo', 'Atlantic/Reykjavik', 'Australia/Adelaide',
    'Australia/Brisbane', 'Australia/Perth', 'Australia/Sydney', 'Europe/Amsterdam', 'Europe/Athens', 'Europe/Berlin',
    'Europe/Istanbul', 'Europe/Lisbon', 'Europe/London', 'Europe/Madrid', 'Europe/Moscow', 'Europe/Paris', 'Europe/Rome',
    'Pacific/Auckland', 'Pacific/Honolulu', 'UTC'
  ];

  const GMT_OFFSETS = [
    -720, -660, -600, -570, -540, -480, -420, -360, -300, -240, -210, -180, -120, -60, 0, 60, 120, 180, 210, 240, 270, 300, 330,
    345, 360, 390, 420, 480, 525, 540, 570, 600, 630, 660, 720, 765, 780, 840
  ];

  const formatters = new Map();

  function zoneFormatter(zone) {
    let formatter = formatters.get(zone);
    if (!formatter) {
      formatter = new Intl.DateTimeFormat('en-US', {
        timeZone: zone,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric'
      });
      formatters.set(zone, formatter);
    }
    return formatter;
  }

  function zoneOffset(zone, timestamp) {
    const parts = {};
    for (const part of zoneFormatter(zone).formatToParts(new Date(timestamp))) parts[part.type] = Number(part.value);
    const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
    return Math.round((asUtc - Math.floor(timestamp / 1000) * 1000) / 60000);
  }

  function detectZone() {
    try {
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
      if (!zone) return null;
      zoneOffset(zone, Date.now());
      return zone;
    } catch (error) {
      return null;
    }
  }

  function clockWorks() {
    return Number.isFinite(Date.now()) && !Number.isNaN(new Date().getTime());
  }

  function offsetLabel(minutes) {
    const sign = minutes < 0 ? '-' : '+';
    const total = Math.abs(minutes);
    const hours = Math.floor(total / 60);
    const rest = total % 60;
    return `GMT${sign}${hours}${rest ? ':' + String(rest).padStart(2, '0') : ''}`;
  }

  function zoneList() {
    try {
      if (typeof Intl.supportedValuesOf === 'function') {
        const zones = Intl.supportedValuesOf('timeZone');
        if (zones.length) return zones.includes('UTC') ? zones : [...zones, 'UTC'];
      }
    } catch (error) {
      return FALLBACK_ZONES;
    }
    return FALLBACK_ZONES;
  }

  function gmtList() {
    return GMT_OFFSETS.map((minutes) => ({ value: `gmt:${minutes}`, label: offsetLabel(minutes) }));
  }

  function regionList() {
    const now = Date.now();
    return zoneList().map((zone) => {
      let label = zone.replace(/_/g, ' ');
      try {
        label += ` (${offsetLabel(zoneOffset(zone, now))})`;
      } catch (error) {
        return null;
      }
      return { value: `zone:${zone}`, label };
    }).filter(Boolean);
  }

  function offsetFor(choice, timestamp) {
    if (choice.startsWith('gmt:')) return Number(choice.slice(4));
    if (choice.startsWith('zone:')) return zoneOffset(choice.slice(5), timestamp);
    const zone = detectZone();
    if (zone) return zoneOffset(zone, timestamp);
    return -new Date(timestamp).getTimezoneOffset();
  }

  function describe(choice) {
    if (choice.startsWith('gmt:')) return offsetLabel(Number(choice.slice(4)));
    if (choice.startsWith('zone:')) {
      const zone = choice.slice(5);
      return `${zone.replace(/_/g, ' ')} (${offsetLabel(zoneOffset(zone, Date.now()))})`;
    }
    const zone = detectZone();
    return zone ? `${zone.replace(/_/g, ' ')} (${offsetLabel(zoneOffset(zone, Date.now()))})` : offsetLabel(-new Date().getTimezoneOffset());
  }

  function isValidChoice(choice) {
    if (choice === 'device') return true;
    if (choice.startsWith('gmt:')) return GMT_OFFSETS.includes(Number(choice.slice(4)));
    if (choice.startsWith('zone:')) {
      try {
        zoneOffset(choice.slice(5), Date.now());
        return true;
      } catch (error) {
        return false;
      }
    }
    return false;
  }

  function fields(timestamp, offsetMinutes) {
    const shifted = new Date(timestamp + offsetMinutes * 60000);
    return {
      year: shifted.getUTCFullYear(),
      month: shifted.getUTCMonth(),
      day: shifted.getUTCDate(),
      hour: shifted.getUTCHours(),
      minute: shifted.getUTCMinutes(),
      second: shifted.getUTCSeconds(),
      shifted
    };
  }

  function timeText(timestamp, offsetMinutes, hour12, withSeconds) {
    const { hour, minute, second } = fields(timestamp, offsetMinutes);
    const pad = (value) => String(value).padStart(2, '0');
    const base = hour12 ? `${hour % 12 === 0 ? 12 : hour % 12}:${pad(minute)}` : `${pad(hour)}:${pad(minute)}`;
    const full = withSeconds ? `${base}:${pad(second)}` : base;
    return hour12 ? `${full} ${hour < 12 ? 'AM' : 'PM'}` : full;
  }

  function dateText(timestamp, offsetMinutes) {
    const shifted = new Date(timestamp + offsetMinutes * 60000);
    return new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' }).format(shifted);
  }

  function store(key, value) {
    try {
      if (value === undefined) return localStorage.getItem(key);
      localStorage.setItem(key, value);
    } catch (error) {
      return null;
    }
    return value;
  }

  function prefersHour12() {
    try {
      return Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12 === true;
    } catch (error) {
      return false;
    }
  }

  function savedHour12() {
    const saved = store('rune.clock.hour12');
    return saved === null ? prefersHour12() : saved === 'true';
  }

  function fillSelect(select, entries, selected) {
    select.textContent = '';
    for (const entry of entries) {
      const option = document.createElement('option');
      option.value = entry.value;
      option.textContent = entry.label;
      select.append(option);
    }
    select.value = entries.some((entry) => entry.value === selected) ? selected : entries[0].value;
  }

  window.RuneTime = {
    detectZone,
    clockWorks,
    regionList,
    gmtList,
    offsetFor,
    offsetLabel,
    describe,
    isValidChoice,
    timeText,
    dateText,
    fields,
    store,
    savedHour12,
    fillSelect
  };
})();
