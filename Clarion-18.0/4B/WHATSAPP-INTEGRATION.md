# Clareon Hybrid 14.2.0

The current local signed fixture is tests/signed-business.cjs. Business selection, media, pause and removal are covered in tests/integrated.cjs. The following earlier integration assessment remains historical. No live provider is connected.

# WhatsApp integration assessment

The official integration path is the WhatsApp Business Platform Cloud API. Account setup, a registered number and an authorised Graph API credential are required for a live integration. Incoming events arrive through a subscribed webhook. Meta recommends the Cloud API. [WhatsApp Business Platform](https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/) · [Cloud and on-premises comparison](https://developers.facebook.com/docs/whatsapp/cloud-vs-onprem)

Verify the callback challenge against the configured verification token. Authenticate event bodies using the application secret and the HMAC-SHA256 signature delivered in the webhook header. Scope accepted notifications to the configured business account and phone number. Retain message IDs for replay checks and route eligible attachments through local review. [Meta Webhooks](https://developers.facebook.com/docs/graph-api/webhooks/getting-started/)

Clareon already ingests selected local WhatsApp exports and synthetic Business JSON, scoped by account, number, sender, category and range. The fixture tests exercise selection, media matching, checkpoint boundaries and replay. Live callback infrastructure and credentialed test-account verification remain open under 9.01 and 9.29.
