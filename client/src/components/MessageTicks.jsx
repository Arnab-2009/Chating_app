import React from 'react';
import { Check, CheckCheck, Clock } from 'lucide-react';

export default function MessageTicks({ status }) {
  if (status === 'SENDING') {
    return <Clock className="w-3.5 h-3.5 text-[#667781] dark:text-[#8696a0] inline-block" aria-label="Sending" />;
  }
  if (status === 'READ') {
    return <CheckCheck className="w-4 h-4 text-[#53bdeb] inline-block" aria-label="Read" />;
  }
  if (status === 'DELIVERED') {
    return <CheckCheck className="w-4 h-4 text-[#667781] dark:text-[#8696a0] inline-block" aria-label="Delivered" />;
  }
  return <Check className="w-4 h-4 text-[#667781] dark:text-[#8696a0] inline-block" aria-label="Sent" />;
}
