import { Injectable, type MessageEvent } from '@nestjs/common';
import { Observable, Subject, interval, map, merge } from 'rxjs';

export type PresenceEventPayload = {
  reason: string;
  at: string;
};

@Injectable()
export class PresenceEventsService {
  private readonly subject = new Subject<PresenceEventPayload>();

  emit(reason: string): void {
    this.subject.next({
      reason,
      at: new Date().toISOString(),
    });
  }

  stream(): Observable<MessageEvent> {
    const presence$ = this.subject.asObservable().pipe(
      map(
        (data): MessageEvent => ({
          type: 'presence',
          data,
        }),
      ),
    );
    const heartbeat$ = interval(25000).pipe(
      map(
        (): MessageEvent => ({
          type: 'heartbeat',
          data: { at: new Date().toISOString() },
        }),
      ),
    );
    return merge(presence$, heartbeat$);
  }
}
