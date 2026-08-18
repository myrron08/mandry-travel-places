import { Component, inject, OnInit } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PlaceCardComponent } from '../../components/place-card/place-card.component';
import { rememberView } from '../../services/view-memory';
import { WishlistService } from '../../services/wishlist.service';

@Component({
  selector: 'app-wishlist-page',
  standalone: true,
  imports: [PlaceCardComponent, RouterLink],
  templateUrl: './wishlist.page.html',
  styleUrl: './wishlist.page.scss',
})
export class WishlistPage implements OnInit {
  readonly wishlist = inject(WishlistService);

  ngOnInit(): void {
    rememberView('/wishlist');
  }
}
