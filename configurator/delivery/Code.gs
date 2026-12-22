// Standalone Apps Script web app. Never log request bodies or verification data.
function validGearRequest(request) {
  if (!request || request.website !== '' ||
      typeof request.id !== 'string' ||
      !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(request.id)) return false

  const fields = ['bike', 'size', 'brand', 'product', 'category', 'url', 'variant', 'notes', 'email']
  for (const key of fields) {
    const value = request[key]
    const limit = key === 'url' ? 2048 : key === 'notes' ? 2000 : 254
    if (typeof value !== 'string' || value.length > limit ||
        (!value.trim() && !['variant', 'notes', 'email'].includes(key)) ||
        /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(value) ||
        (key !== 'notes' && /[\t\r\n\u2028\u2029]/.test(value))) return false
    request[key] = value.trim()
  }

  // Apps Script has no browser URL constructor. Accept plain DNS names only.
  const link = /^https?:\/\/([^/?#]+)(?:[/?#].*)?$/i.exec(request.url)
  const domain = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i
  if (!link || !domain.test(link[1]) || /[\s\\]/.test(request.url)) return false
  if (request.email) {
    const parts = request.email.split('@')
    if (parts.length !== 2 || !domain.test(parts[1]) ||
        !/^[a-z0-9_+.'%-]{1,64}$/i.test(parts[0]) || /^\.|\.\.|\.$/.test(parts[0])) return false
  }
  return ['Bags', 'Hydration', 'Cargo cages', 'Racks', 'Other'].includes(request.category)
}

function verifyGearToken(token, secret) {
  if (!secret || typeof token !== 'string' || !token.trim() || token.length > 2048) return false
  const response = UrlFetchApp.fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'post', payload: {secret, response: token},
    followRedirects: false, muteHttpExceptions: true
  })
  if (response.getResponseCode() !== 200) return false
  const result = JSON.parse(response.getContentText())
  return result.success === true && result.hostname === 'estebanl.github.io' &&
    result.action === 'gear_request'
}

function doPost(event) {
  function reply(data) {
    return ContentService.createTextOutput(JSON.stringify(data))
      .setMimeType(ContentService.MimeType.JSON)
  }
  let request
  try {
    if (event.postData.length > 32000) return reply({error: 'invalid'})
    request = JSON.parse(event.postData.contents)
    if (!validGearRequest(request)) return reply({error: 'invalid'})
  } catch {
    return reply({error: 'invalid'})
  }

  const properties = PropertiesService.getScriptProperties()
  const recipient = properties.getProperty('RECIPIENT')
  if (!recipient) return reply({error: 'unavailable'})
  try {
    if (!verifyGearToken(request.token, properties.getProperty('TURNSTILE_SECRET'))) {
      return reply({error: 'verification'})
    }
  } catch {
    return reply({error: 'unavailable'})
  }

  const lock = LockService.getScriptLock()
  if (!lock.tryLock(3000)) return reply({error: 'limited'})
  try {
    // Store only opaque request IDs and timestamps for retry protection.
    const now = Date.now()
    const recent = JSON.parse(properties.getProperty('RECENT') || '[]')
      .filter(entry => now - entry.time < 86400000)
    if (recent.some(entry => entry.id === request.id)) return reply({accepted: true})
    if (recent.length >= 40 || recent.filter(entry => now - entry.time < 60000).length >= 5
        || MailApp.getRemainingDailyQuota() < 1) return reply({error: 'limited'})

    const {bike, size, brand, product, category, url, variant, notes, email} = request
    const body = [
      'Rider submission. Links and reply address are unverified.', '',
      'Bike: ' + bike, 'Size: ' + size, 'Brand: ' + brand, 'Product: ' + product,
      'Category: ' + category, 'Manufacturer URL: ' + url, 'Variant: ' + (variant || 'unspecified'),
      'Notification email: ' + (email || 'none'), 'Notes: ' + notes
    ].join('\n')
    MailApp.sendEmail(recipient, 'Rig Studio gear request', body, email ? {replyTo: email} : {})
    recent.push({id: request.id, time: now})
    properties.setProperty('RECENT', JSON.stringify(recent))
    return reply({accepted: true})
  } catch {
    return reply({error: 'unavailable'})
  } finally {
    lock.releaseLock()
  }
}
