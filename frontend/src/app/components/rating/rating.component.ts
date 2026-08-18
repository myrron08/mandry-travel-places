import { Component, input } from '@angular/core';

@Component({
  selector: 'app-rating',
  standalone: true,
  template: `
    @if (value() == null) {
      <span class="rating rating--empty">без оцінки</span>
    } @else {
      <span class="rating" [attr.aria-label]="'Рейтинг ' + value()">
        @for (star of stars; track star) {
          <span [class.is-on]="star <= rounded()">★</span>
        }
        <b>{{ value() }}</b>
      </span>
    }
  `,
  styles: [`
    .rating {
      display: inline-flex;
      align-items: center;
      gap: 2px;
      color: #c9b29a;
      font-size: 0.92rem;
    }
    .rating span.is-on { color: var(--clay); }
    .rating b {
      margin-left: 6px;
      color: var(--ink);
      font-size: 0.86rem;
      font-weight: 650;
    }
    .rating--empty { color: var(--muted); font-size: 0.82rem; }
  `],
})
export class RatingComponent {
  readonly value = input<number | null>(null);
  readonly stars = [1, 2, 3, 4, 5];

  rounded(): number {
    const value = this.value();
    return value == null ? 0 : Math.round(value);
  }
}
