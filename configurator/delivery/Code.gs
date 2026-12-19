// Deploy as a standalone Google Apps Script web app. Never log the POST body.
function doPost(event) {
  function reply(data) {
    return ContentService.createTextOutput(JSON.stringify(data))
      .setMimeType(ContentService.MimeType.JSON)
  }
  let request
  try {
    if (event.postData.length > 32000) return reply({error: 'invalid'})
    request = JSON.parse(event.postData.contents)
    const fields = ['bike', 'size', 'brand', 'product', 'category', 'url', 'variant', 'notes', 'email']
    for (const key of fields) {
      const value = request[key].trim()
      const limit = key === 'url' ? 2048 : key === 'notes' ? 2000 : 254
      if (value.length > limit || (!value && !['variant', 'notes', 'email'].includes(key))
          || (key !== 'notes' && /[\r\n]/.test(value))) return reply({error: 'invalid'})
      request[key] = value
    }
    if (request.website !== '' || typeof request.id !== 'string'
        || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(request.id)
        || !/^https?:\/\/[^\s/@?#]+(?:[/?#]\S*)?$/i.test(request.url)
        || (request.email && !/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(request.email))) {
      return reply({error: 'invalid'})
    }
  } catch {
    return reply({error: 'invalid'})
  }

  const lock = LockService.getScriptLock()
  if (!lock.tryLock(3000)) return reply({error: 'limited'})
  try {
    const properties = PropertiesService.getScriptProperties()
    const recipient = properties.getProperty('RECIPIENT')
    if (!recipient) return reply({error: 'unavailable'})
    // Only opaque request IDs and timestamps survive a submission.
    const now = Date.now()
    const recent = JSON.parse(properties.getProperty('RECENT') || '[]')
      .filter(entry => now - entry.time < 86400000)
    if (recent.some(entry => entry.id === request.id)) return reply({accepted: true})
    if (recent.length >= 40 || recent.filter(entry => now - entry.time < 60000).length >= 5
        || MailApp.getRemainingDailyQuota() < 1) return reply({error: 'limited'})

    const {bike, size, brand, product, category, url, variant, notes, email} = request
    const body = [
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
