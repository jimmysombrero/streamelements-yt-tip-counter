A jewel donation event has the shape of

details.listener === event

event {
  "type": "jewels",
  "provider": "youtube",
  "channel": "",
  "flagged": false,
  "createdAt": "2026-09-19T17:34:42.457Z",
  "data": {
    "amount": 10,
    "username": "@,
    "displayName": "@,
    "providerId": "",
    "avatar": "",
    "quantity": 0
  },
  "_id": "",
  "expiresAt": "2026-10-17T17:34:43.901Z",
  "updatedAt": "2026-09-19T17:34:42.457Z",
  "activityId": "",
  "sessionEventsCount": 0
}

A super chat donation event has the shape of 
details.listener === event
{
  "type": "superchat",
  "provider": "youtube",
  "channel": "",
  "flagged": false,
  "createdAt": "2026-08-08T16:25:43.891Z",
  "data": {
    "amount": 5,
    "currency": "USD",
    "username": "@xxxxxx",
    "providerId": "",
    "message": "Allison is so nice, so good to see her audience grow so much",
    "avatar": "",
    "quantity": 0
  },
  "_id": "",
  "expiresAt": "2026-09-05T16:25:46.044Z",
  "updatedAt": "2026-08-08T16:25:43.891Z",
  "activityId": "",
  "sessionEventsCount": 7
}

##An example of a super sticker event message.##

dteails.listener === message

{
  "service": "youtube",
  "data": {
    "kind": "youtube#liveChatMessage",
    "etag": "",
    "id": "",
    "snippet": {
      "type": "superStickerEvent",
      "liveChatId": "",
      "authorChannelId": "",
      "publishedAt": "",
      "hasDisplayContent": true,
      "displayMessage": "SEK 20.00 from @xxxxxxx: \"Shiba dog with a big smile on his face, tilting his head\"",
      "superStickerDetails": {
        "amountMicros": "20000000",
        "currency": "SEK",
        "amountDisplayString": "SEK 20.00",
        "tier": 1,
        "superStickerMetadata": {
          "stickerId": "bushiba_head_tilt",
          "altText": "Shiba dog with a big smile on his face, tilting his head",
          "altTextLanguage": "en_US"
        }
      }
    },
    "authorDetails": {
      "channelId": "",
      "channelUrl": "",
      "displayName": "@xxxxxxxx",
      "profileImageUrl": "",
      "isVerified": false,
      "isChatOwner": false,
      "isChatSponsor": true,
      "isChatModerator": false
    },
    "msgId": "",
    "userId": "",
    "nick": "@xxxxxx",
    "badges": [],
    "displayName": "@xxxxxx",
    "isAction": false,
    "time": 1786204926232,
    "tags": [],
    "displayColor": null,
    "channel": "",
    "text": "",
    "emotes": [],
    "avatar": ""
  },
  "renderedText": "<span></span>"
}

SE_API

SE_API is a set of functions that provide access to various personalized features for custom widgets. You can check the ones available below:

    .store - A key-value store where objects can be saved globally in a permanent way. The stored data is accessible to other custom widgets under the same account.

SE_API.store.set(key, value)

Stores an object in the database under the specified key.
Name 	Type 	Description
key 	string 	Key to store the object under. Can be any alphanumeric string.
value 	object 	The object to store.

Returns: No documented return value. Each call emits an onEventReceived event with the kvstore:update listener for every custom widget.

Caution

Setting a value will completely overwrite any existing data stored under the same key. Ensure you send the full object, as partial updates are not supported.

Note

Keys cannot be removed once created. You can update their values as often as needed, but deletion is not possible so far.

const object = { "item1":"value1", "item2":"value2" }

SE_API.store.set("keyName", object);

Example payload of the kvstore:update event it emits:

{
  "detail": {
    "listener": "kvstore:update",
    "event": {
      "data": {
        "key": "customWidget.keyName",
        "value": {
          "item1": "value1",
          "item2": "value2"
        }
      }
    }
  }
}

SE_API.store.get(key)

Retrieves the contents stored under the specified key.
Name 	Type 	Description
key 	string 	Key to read the stored object from.

Returns: A Promise that resolves with the full object stored in the database.

SE_API.store.get('keyName').then(obj => {
  console.log(obj);
  /*
  The result would look like below:
  {
   "item1": "value1",
   "item2": "value2"
  }
  */
});

obj.detail.listener provides information about the event type. This value is a string. Possible values:
Listener 	Fires when
follower-latest 	New follower
subscriber-latest 	New subscriber
host-latest 	New host
cheer-latest 	New cheer
kicks-latest 	New KICKs gift (Kick)
tip-latest 	New tip
raid-latest 	New raid
message 	New chat message received
delete-message 	Chat message removed
delete-messages 	Chat messages by userId removed
event:skip 	User clicked “skip alert” button in activity feed
alertService:toggleSound 	User clicked “mute/unmute alerts” button in activity feed
bot:counter 	Update of bot counter
kvstore:update 	Update of SE_API store value
widget-button 	User clicked custom field button in widget properties
Event details

obj.detail.event provides information about event details. It contains a few keys. For -latest events it is:
Field 	Description
name 	User who triggered the action
amount 	Amount of action
message 	Message attached to sub
gifted 	If this is a gift event for viewer
sender 	If it was a gift, a gifter (for community and single gifts)
bulkGifted 	If it is INITIAL event of community gift (${event.sender} gifted ${event.amount} subs to community)
isCommunityGift 	If it is one of community gifts train (${event.sender} gifted ${event.name} a sub as part of random giveaway!)
playedAsCommunityGift 	If the event was played as part of “cumulative sub bomb alert”

There is also userCurrency for donations, you can use it (if initialized by let userCurrency;). For example: userCurrency.symbol


a chat message has the shape of 

{
  "kind": "youtube#liveChatMessage",
  "etag": "joNqfOov4YhUTK1ly5QnEw2O_04",
  "id": "LCC.EhwKGkNQakd1YS0tZ293REZWa1AxZ0FkMFU0VzNn",
  "snippet": {
    "type": "textMessageEvent",
    "liveChatId": "KicKGFVDT2p0eVFPaTNNUjhYT3lzMFdOZmtKZxILMXFObko0UHU5bTA",
    "authorChannelId": "noRfodywm2MXfIUCp9nm2MX",
    "publishedAt": "2025-03-11T16:51:20.385245+00:00",
    "hasDisplayContent": true,
    "displayMessage": ":face-blue-smiling: Testing message",
    "textMessageDetails": {
      "messageText": ":face-blue-smiling: Testing message"
    }
  },
  "authorDetails": {
    "channelId": "noRfodywm2MXfIUCp9nm2MX",
    "channelUrl": "http://www.youtube.com/channel/noRfodywm2MXfIUCp9nm2MX",
    "displayName": "userName",
    "profileImageUrl": "https://yt3.ggpht.com/MkVId1UPvXogOyUqSyaFRZD2eFHqNaThFYO4-YNWAA4sQGvCPdoZKDkN5qgPUQ9BRiajmtcU=s88-c-k-c0x00ffffff-no-rj",
    "isVerified": false,
    "isChatOwner": false,
    "isChatSponsor": false,
    "isChatModerator": true
  },
  "msgId": "LCC.EhwKGkNQakd1YS0tZ293REZWa1AxZ0FkMFU0VzNn",
  "userId": "noRfodywm2MXfIUCp9nm2MX",
  "nick": "username",
  "badges": [
  ],
  "displayName": "userName",
  "isAction": false,
  "time": 1741711893915,
  "tags": [
  ],
  "displayColor": null,
  "channel": "noRfodywm2MXfIUCp9nm2MX",
  "text": ":face-blue-smiling: Testing message",
  "emotes": [
  ],
  "avatar": "https://yt3.ggpht.com/MkVId1UPvXogOyUqSyaFRZD2eFHqNaThFYO4-YNWAA4sQGvCPdoZKDkN5qgPUQ9BRiajmtcU=s88-c-k-c0x00ffffff-no-rj"
}