import { AgentToolInterface } from '@gitroom/nestjs-libraries/chat/agent.tool.interface';
import { createTool } from '@mastra/core/tools';
import { z } from 'zod';
import { Injectable } from '@nestjs/common';
import { checkAuth } from '@gitroom/nestjs-libraries/chat/auth.context';
import {
  addCalendarDays,
  formatOffsetLabel,
  getTimezoneOffsetMinutes,
  getWallClockParts,
  sanitizeTimezone,
  wallTimeInZoneToUtcDate,
} from '@gitroom/nestjs-libraries/chat/timezone.helper';

@Injectable()
export class ResolveScheduleTimeTool implements AgentToolInterface {
  name = 'resolveScheduleTimeTool';
  optionalOnSelfHosted = true;

  run() {
    return createTool({
      id: 'resolveScheduleTimeTool',
      description: `Deterministically convert a user's relative or local schedule date & time (e.g. "7h15 sáng mai", "9h sáng mai", "20h tối nay", or "2026-12-05 14:30") into exact future UTC ISO-8601 timestamp ("scheduledDateUtc") using the user's current timezone.
ALWAYS call this tool BEFORE calling approveAction or integrationSchedulePostTool when scheduling a post — NEVER do date or timezone subtraction in your head.`,
      mcp: {
        annotations: {
          title: 'Resolve Local Schedule Time to UTC',
          readOnlyHint: true,
          destructiveHint: false,
          idempotentHint: true,
          openWorldHint: false,
        },
      },
      inputSchema: z.object({
        dayOffset: z
          .number()
          .int()
          .min(0)
          .max(365)
          .nullish()
          .describe(
            'Relative days from today in user local timezone: 0 = today, 1 = tomorrow ("ngày mai"), 2 = day after tomorrow ("ngày kia"), 7 = next week. Always use this for relative date requests and leave localDate null.'
          ),
        localDate: z
          .string()
          .nullish()
          .describe(
            'Explicit calendar date "YYYY-MM-DD". ONLY pass when dayOffset is NOT applicable (user named an exact date like "05/12/2026"). Leave null/omitted when dayOffset is set.'
          ),
        localTime: z
          .string()
          .describe(
            '24-hour local clock time in "HH:mm" format (e.g. "07:15", "09:00", "20:30").'
          ),
      }),
      outputSchema: z.object({
        valid: z.boolean(),
        isPast: z.boolean(),
        timezone: z.string(),
        utcOffset: z.string(),
        currentLocalTime: z.string(),
        localDateTime: z.string().optional(),
        scheduledTime: z.string().optional(),
        scheduledDateUtc: z.string().optional(),
        tomorrowAlternativeUtc: z.string().optional(),
        tomorrowAlternativeTime: z.string().optional(),
        error: z.string().optional(),
      }),
      execute: async (inputData, context) => {
        checkAuth(inputData, context);
        const tz = sanitizeTimezone(
          (context?.requestContext as any)?.get('timezone') as string
        );

        const now = new Date();
        const nowWall = getWallClockParts(now, tz);
        const nowOffset = getTimezoneOffsetMinutes(now.getTime(), tz);
        const currentLocalTime = `${nowWall.date} ${nowWall.time} (${tz}, ${formatOffsetLabel(nowOffset)})`;

        const timeMatch = String(inputData.localTime || '')
          .trim()
          .match(/^(\d{1,2}):(\d{2})$/);
        if (!timeMatch) {
          return {
            valid: false,
            isPast: false,
            timezone: tz,
            utcOffset: formatOffsetLabel(nowOffset),
            currentLocalTime,
            error: `Invalid localTime "${inputData.localTime}". Pass 24-hour "HH:mm" (e.g. "07:15" or "09:00").`,
          };
        }

        const hour = Number(timeMatch[1]);
        const minute = Number(timeMatch[2]);
        if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
          return {
            valid: false,
            isPast: false,
            timezone: tz,
            utcOffset: formatOffsetLabel(nowOffset),
            currentLocalTime,
            error: `Out-of-range localTime "${inputData.localTime}". Hour must be 00-23, minute 00-59.`,
          };
        }

        let targetY: number;
        let targetM: number;
        let targetD: number;
        let targetDateStr: string;

        // Always prefer dayOffset when provided so LLM date guesswork on localDate cannot override "tomorrow" / relative offsets.
        if (
          typeof inputData.dayOffset === 'number' &&
          Number.isFinite(inputData.dayOffset)
        ) {
          const added = addCalendarDays(
            nowWall.year,
            nowWall.month,
            nowWall.day,
            Math.trunc(inputData.dayOffset)
          );
          targetY = added.year;
          targetM = added.month;
          targetD = added.day;
          targetDateStr = added.date;
        } else if (inputData.localDate && inputData.localDate.trim()) {
          const dm = inputData.localDate
            .trim()
            .match(/^(\d{4})-(\d{2})-(\d{2})$/);
          if (!dm) {
            return {
              valid: false,
              isPast: false,
              timezone: tz,
              utcOffset: formatOffsetLabel(nowOffset),
              currentLocalTime,
              error: `Invalid localDate "${inputData.localDate}". Use "YYYY-MM-DD" or pass dayOffset instead.`,
            };
          }
          targetY = Number(dm[1]);
          targetM = Number(dm[2]);
          targetD = Number(dm[3]);
          targetDateStr = inputData.localDate.trim();
        } else {
          const added = addCalendarDays(
            nowWall.year,
            nowWall.month,
            nowWall.day,
            0
          );
          targetY = added.year;
          targetM = added.month;
          targetD = added.day;
          targetDateStr = added.date;
        }

        const targetUtc = wallTimeInZoneToUtcDate({
          year: targetY,
          month: targetM,
          day: targetD,
          hour,
          minute,
          second: 0,
          timeZone: tz,
        });
        const targetOffset = formatOffsetLabel(
          getTimezoneOffsetMinutes(targetUtc.getTime(), tz)
        );
        const hhmm = `${String(hour).padStart(2, '0')}:${String(
          minute
        ).padStart(2, '0')}`;
        const localDateTime = `${targetDateStr} ${hhmm}`;
        const scheduledTime = `${localDateTime} (${tz}, ${targetOffset})`;
        const scheduledDateUtc = targetUtc.toISOString();

        if (targetUtc.getTime() <= Date.now() + 30_000) {
          const tmr = addCalendarDays(nowWall.year, nowWall.month, nowWall.day, 1);
          const tmrUtc = wallTimeInZoneToUtcDate({
            year: tmr.year,
            month: tmr.month,
            day: tmr.day,
            hour,
            minute,
            second: 0,
            timeZone: tz,
          });
          return {
            valid: false,
            isPast: true,
            timezone: tz,
            utcOffset: targetOffset,
            currentLocalTime,
            localDateTime,
            scheduledTime,
            scheduledDateUtc,
            tomorrowAlternativeUtc: tmrUtc.toISOString(),
            tomorrowAlternativeTime: `${tmr.date} ${hhmm} (${tz}, ${targetOffset})`,
            error: `Resolved time ${scheduledTime} is in the past relative to current time ${currentLocalTime}. Call resolveScheduleTimeTool with dayOffset=1 for tomorrow or ask the user.`,
          };
        }

        return {
          valid: true,
          isPast: false,
          timezone: tz,
          utcOffset: targetOffset,
          currentLocalTime,
          localDateTime,
          scheduledTime,
          scheduledDateUtc,
        };
      },
    });
  }
}

