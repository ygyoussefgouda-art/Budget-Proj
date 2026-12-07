package com.budgetme.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;

import java.util.LinkedHashMap;
import java.util.Map;

/**
 * 5.0.0: payment SMS (Vodafone Cash, banks) as they arrive, for drafts. Needs RECEIVE_SMS only: Masrofy never reads
 * the SMS inbox (owner's decision). Messages from senders the user didn't pick are dropped here, unread.
 */
public class SmsReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) return;
        SmsMessage[] parts = Telephony.Sms.Intents.getMessagesFromIntent(intent);
        if (parts == null) return;
        // A long SMS arrives in parts: join them per sender.
        Map<String, StringBuilder> bySender = new LinkedHashMap<>();
        for (SmsMessage m : parts) {
            if (m == null) continue;
            String from = m.getDisplayOriginatingAddress();
            if (from == null || !CaptureStore.watchesSender(context, from)) continue;
            StringBuilder sb = bySender.get(from);
            if (sb == null) bySender.put(from, sb = new StringBuilder());
            String body = m.getDisplayMessageBody();
            if (body != null) sb.append(body);
        }
        for (Map.Entry<String, StringBuilder> e : bySender.entrySet()) CaptureStore.add(context, "sms", e.getKey(), e.getValue().toString());
    }
}
