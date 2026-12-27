import test from 'node:test'
import assert from 'node:assert/strict'

const {
  generateWAMessageContent,
  generateWAMessageFromContent,
  getInteractiveResponse,
  normalizeMessageContent,
  getContentType,
  proto
} = await import('../dist/index.mjs')

const me = '111@s.whatsapp.net'
const jid = '222@s.whatsapp.net'
const build = async content => generateWAMessageContent(content, { userJid: me })

test('text, location, contact and poll messages build', async () => {
  assert.ok((await build({ text: 'hello' })).extendedTextMessage.text === 'hello')
  assert.ok((await build({ location: { degreesLatitude: 1, degreesLongitude: 2 } })).locationMessage)
  assert.ok((await build({
    contacts: { displayName: 'A', contacts: [{ vcard: 'BEGIN:VCARD' }] }
  })).contactMessage)
  assert.ok((await build({
    poll: { name: 'Lunch?', values: ['Pizza', 'Sushi'], selectableCount: 1 }
  })).pollCreationMessageV3)
})

test('replyButtons build an interactiveMessage with quick replies', async () => {
  const msg = await build({
    replyButtons: {
      body: 'Continue?',
      footer: 'footer',
      buttons: [{ id: 'yes', text: 'Yes' }, { id: 'no', text: 'No' }]
    }
  })
  const buttons = msg.interactiveMessage.nativeFlowMessage.buttons
  assert.equal(buttons.length, 2)
  assert.equal(JSON.parse(buttons[0].buttonParamsJson).id, 'yes')
})

test('interactive quick replies and cta buttons build', async () => {
  const quick = await build({
    interactive: {
      body: 'Pick a size',
      nativeFlow: { buttons: [{ type: 'quick_reply', id: 'size_s', text: 'Small' }] }
    }
  })
  assert.equal(quick.interactiveMessage.nativeFlowMessage.buttons.length, 1)

  const cta = await build({
    interactive: {
      body: 'Links',
      nativeFlow: {
        buttons: [
          { type: 'cta_url', text: 'Open', url: 'https://example.com' },
          { type: 'cta_call', text: 'Call', phoneNumber: '+15551234567' },
          { type: 'cta_copy', text: 'Copy', code: 'ABC123' }
        ],
        limitedTimeOffer: { text: '20% off', copyCode: 'SAVE20' }
      }
    }
  })
  const params = cta.interactiveMessage.nativeFlowMessage.buttons.map(b => b.name)
  assert.deepEqual(params, ['cta_url', 'cta_call', 'cta_copy'])
})

test('list builds a listMessage with sections', async () => {
  const msg = await build({
    list: {
      title: 'Menu',
      body: 'Pick',
      buttonText: 'Open',
      sections: [{ title: 'Drinks', rows: [{ id: 'water', title: 'Water' }] }]
    }
  })
  assert.equal(msg.listMessage.sections[0].rows[0].rowId, 'water')
})

test('getInteractiveResponse reads template, list and native flow replies', () => {
  const template = getInteractiveResponse({
    message: {
      templateButtonReplyMessage: { selectedId: 'yes', selectedDisplayText: 'Yes' }
    }
  })
  assert.equal(template.type, 'template')
  assert.equal(template.id, 'yes')

  const list = getInteractiveResponse({
    message: {
      listResponseMessage: {
        title: 'Water',
        singleSelectReply: { selectedRowId: 'water' }
      }
    }
  })
  assert.equal(list.type, 'list')
  assert.equal(list.id, 'water')

  const flow = getInteractiveResponse({
    message: {
      interactiveResponseMessage: {
        nativeFlowResponseMessage: {
          name: 'quick_reply',
          paramsJson: JSON.stringify({ id: 'size_s', display_text: 'Small' })
        }
      }
    }
  })
  assert.equal(flow.type, 'native_flow')
  assert.equal(flow.id, 'size_s')

  assert.equal(getInteractiveResponse({ message: { conversation: 'plain' } }), undefined)
})

test('normalizeMessageContent and getContentType read a text message', async () => {
  const msg = await build({ text: 'hello' })
  const content = normalizeMessageContent(msg)
  assert.equal(getContentType(content), 'extendedTextMessage')
})

test('carousel and template shapes build (no media upload)', async () => {
  const carousel = generateWAMessageFromContent(jid, {
    interactiveMessage: proto.Message.InteractiveMessage.create({
      body: { text: 'Look' },
      carouselMessage: {
        cards: [{
          header: { hasMediaAttachment: true, imageMessage: proto.Message.ImageMessage.create({ url: 'https://example.com/a.jpg' }) },
          body: { text: 'Card 1' },
          nativeFlowMessage: { buttons: [] }
        }]
      }
    })
  }, { userJid: me })
  assert.equal(carousel.message.interactiveMessage.carouselMessage.cards.length, 1)

  const template = await build({
    template: { body: 'T', buttons: [{ type: 'quick_reply', id: 'a', text: 'A' }] }
  })
  assert.ok(template.templateMessage)
})
