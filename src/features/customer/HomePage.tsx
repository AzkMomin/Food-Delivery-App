import { APP_KIND, websiteUrl } from "../../lib/platform.ts";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import type {
  Coupon,
  DishHit,
  RestaurantSummary,
} from "../../../shared/types.ts";
import { api } from "../../api/client.ts";
import { FoodArt } from "../../components/food/FoodArt.tsx";
import { VegMark } from "../../components/food/VegMark.tsx";
import { Button, buttonClass } from "../../components/ui/Button.tsx";
import {
  EmptyState,
  Loadable,
  Skeleton,
} from "../../components/ui/Feedback.tsx";
import { Switch } from "../../components/ui/Form.tsx";
import { plural } from "../../lib/format.ts";
import { useDebounced, usePageTitle } from "../../lib/hooks.ts";
import { useConfig, useMoney } from "../../state/config.tsx";
import { CouponTicket } from "./CouponTicket.tsx";
import { LocationBanner } from "./LocationBanner.tsx";
import { MealSuggestions } from "./MealSuggestions.tsx";
import { useFavorites } from "./favorites.ts";
import { RestaurantCard } from "./RestaurantCard.tsx";

interface SearchResult {
  restaurants: RestaurantSummary[];
  dishes: DishHit[];
  cuisines: string[];
}

/** Filters live in the address bar, so Back and shared links keep them. */
function useFilters() {
  const [params, setParams] = useSearchParams();
  const set = (key: string, value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) next.set(key, value);
        else next.delete(key);
        return next;
      },
      { replace: true },
    );
  return { params, set, clear: () => setParams({}, { replace: true }) };
}

function useSearchBox(urlValue: string, onSearch: (value: string) => void) {
  const [text, setText] = useState(urlValue);
  const debounced = useDebounced(text, 300);
  const sent = useRef(urlValue);

  // Adopt changes made elsewhere (Back button, Home link).
  useEffect(() => {
    if (urlValue !== sent.current) {
      sent.current = urlValue;
      setText(urlValue);
    }
  }, [urlValue]);

  useEffect(() => {
    const value = debounced.trim();
    if (debounced === text && value !== sent.current) {
      sent.current = value;
      onSearch(value);
    }
  }, [debounced]);

  return [text, setText] as const;
}

export default function HomePage() {
  const { settings } = useConfig();
  const money = useMoney();
  const { params, set, clear } = useFilters();
  const favorites = useFavorites();
  usePageTitle("", settings.appName);

  const q = params.get("q") ?? "";
  const cuisine = params.get("cuisine") ?? "";
  const veg = params.get("veg") === "1";
  const rating = params.get("rating") === "4";
  const fast = params.get("fast") === "1";
  const onlyFavorites = params.get("fav") === "1" && favorites.enabled;
  const sort = params.get("sort") ?? "relevance";
  const filtering = Boolean(
    q || cuisine || veg || rating || fast || onlyFavorites,
  );

  const [text, setText] = useSearchBox(q, (value) => set("q", value));

  const apiParams = new URLSearchParams();
  if (q) apiParams.set("q", q);
  if (cuisine) apiParams.set("cuisine", cuisine);
  if (veg) apiParams.set("veg", "1");
  if (rating) apiParams.set("rating", "4");
  if (fast) apiParams.set("fast", "1");
  if (sort !== "relevance") apiParams.set("sort", sort);
  const search = apiParams.toString();

  const results = useQuery({
    queryKey: ["restaurants", search],
    queryFn: ({ signal }) =>
      api.get<SearchResult>(
        `/restaurants${search ? `?${search}` : ""}`,
        signal,
      ),
    placeholderData: keepPreviousData,
  });
  const offers = useQuery({
    queryKey: ["coupons", 0],
    queryFn: () => api.get<{ coupons: Coupon[] }>("/coupons"),
    staleTime: 5 * 60_000,
  });

  return (
    <div className="home">
      {!settings.acceptingOrders && (
        <p className="notice notice-amber" role="status">
          We are not taking orders right now. You can still browse the menus.
        </p>
      )}

      <LocationBanner />

      <section className="home-hero">
        <div className="hero-top">
          <div className="hero-copy">
            <p className="hero-tagline">{settings.tagline}</p>
            <h1>Kuch zaikedaar ho jaaye?</h1>
            <p className="hero-sub">
              Hot, fresh food from the best kitchens near you, at your door in
              minutes.
            </p>
          </div>
          <div className="hero-plates" aria-hidden="true">
            <FoodArt name="Biryani" className="plate-1" />
            <FoodArt name="Pizza" className="plate-2" />
            <FoodArt name="Chocolate cake" className="plate-3" />
          </div>
        </div>
        <form
          role="search"
          className="search-box"
          onSubmit={(e) => e.preventDefault()}
        >
          <Search size={20} aria-hidden="true" />
          <input
            type="search"
            aria-label="Search restaurants, cuisines or dishes"
            placeholder="Search dishes, cuisines or restaurants"
            value={text}
            maxLength={60}
            onChange={(e) => setText(e.target.value)}
            enterKeyHint="search"
          />
          {text && (
            <button
              type="button"
              className="search-clear"
              aria-label="Clear search"
              onClick={() => setText("")}
            >
              <X size={18} />
            </button>
          )}
        </form>
        <div className="filters">
          <Switch
            label="Veg only"
            checked={veg}
            onChange={(on) => set("veg", on ? "1" : "")}
          />
          <button
            type="button"
            className="chip"
            aria-pressed={rating}
            onClick={() => set("rating", rating ? "" : "4")}
          >
            Rated 4.0+
          </button>
          <button
            type="button"
            className="chip"
            aria-pressed={fast}
            onClick={() => set("fast", fast ? "" : "1")}
          >
            30 min or less
          </button>
          {favorites.enabled && (
            <button
              type="button"
              className="chip"
              aria-pressed={onlyFavorites}
              onClick={() => set("fav", onlyFavorites ? "" : "1")}
            >
              Favourites
            </button>
          )}
          <label className="sort-select">
            <span className="sr-only">Sort by</span>
            <select
              value={sort}
              onChange={(e) =>
                set(
                  "sort",
                  e.target.value === "relevance" ? "" : e.target.value,
                )
              }
            >
              <option value="relevance">Sort: Recommended</option>
              <option value="rating">Sort: Top rated</option>
              <option value="delivery_time">Sort: Fastest</option>
              <option value="cost_low">Sort: Cost, low to high</option>
              <option value="cost_high">Sort: Cost, high to low</option>
            </select>
          </label>
        </div>
      </section>

      <Loadable
        query={results}
        skeleton={
          <div className="card-grid">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <Skeleton key={i} className="rcard-skeleton" />
            ))}
          </div>
        }
      >
        {(data) => {
          const restaurants = onlyFavorites
            ? data.restaurants.filter((r) => favorites.ids.has(r.id))
            : data.restaurants;
          return (
            <>
              {!filtering && <MealSuggestions />}

              {!q && data.cuisines.length > 1 && (
                <section aria-labelledby="cravings-title">
                  <h2 id="cravings-title">Pick a craving</h2>
                  <nav className="cuisine-rail" aria-label="Cuisines">
                    {data.cuisines.map((name) => (
                      <button
                        key={name}
                        type="button"
                        aria-pressed={cuisine === name}
                        onClick={() =>
                          set("cuisine", cuisine === name ? "" : name)
                        }
                      >
                        <FoodArt name={name} />
                        <span>{name}</span>
                      </button>
                    ))}
                  </nav>
                </section>
              )}

              {!filtering && offers.data && offers.data.coupons.length > 0 && (
                <section aria-labelledby="offers-title">
                  <h2 id="offers-title">Offers for you</h2>
                  <div className="ticket-rail">
                    {offers.data.coupons.map((coupon) => (
                      <CouponTicket key={coupon.id} coupon={coupon} />
                    ))}
                  </div>
                </section>
              )}

              {data.dishes.length > 0 && (
                <section aria-labelledby="dishes-title">
                  <h2 id="dishes-title">Dishes matching “{q}”</h2>
                  <ul className="dish-hits">
                    {data.dishes.map((dish) => (
                      <li key={dish.itemId}>
                        <Link
                          to={`/r/${dish.restaurantSlug}?item=${dish.itemId}`}
                        >
                          <FoodArt
                            src={dish.imageUrl}
                            name={dish.name}
                            hints={dish.artHints}
                          />
                          <span>
                            <strong>
                              <VegMark veg={dish.isVeg} />
                              {dish.name}
                            </strong>
                            <span className="muted">{dish.restaurantName}</span>
                          </span>
                          <span className="price">{money(dish.price)}</span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section aria-labelledby="restaurants-title">
                <div className="section-head">
                  <h2 id="restaurants-title">
                    {filtering
                      ? `${plural(restaurants.length, "restaurant")} found`
                      : "Restaurants near you"}
                  </h2>
                  {filtering && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setText("");
                        clear();
                      }}
                    >
                      Clear filters
                    </Button>
                  )}
                </div>
                {restaurants.length ? (
                  <div
                    className={`card-grid ${results.isPlaceholderData ? "is-loading" : ""}`}
                  >
                    {restaurants.map((r) => (
                      <RestaurantCard
                        key={r.id}
                        restaurant={r}
                        favorite={favorites.ids.has(r.id)}
                        onToggleFavorite={
                          favorites.enabled
                            ? () => favorites.toggle(r)
                            : undefined
                        }
                      />
                    ))}
                  </div>
                ) : (
                  <EmptyState
                    title={
                      onlyFavorites
                        ? "No favourites here yet"
                        : filtering
                          ? "No restaurants match"
                          : "No restaurants yet"
                    }
                    text={
                      onlyFavorites
                        ? "Tap the heart on a restaurant to save it."
                        : filtering
                          ? "Try another search or remove a filter."
                          : "Restaurants show up here as soon as they join."
                    }
                    action={
                      filtering ? (
                        <Button
                          onClick={() => {
                            setText("");
                            clear();
                          }}
                        >
                          Show all restaurants
                        </Button>
                      ) : APP_KIND ? (
                        <a
                          className={buttonClass()}
                          href={websiteUrl("/partner-signup")}
                          target="_blank"
                          rel="noreferrer"
                        >
                          List your restaurant
                        </a>
                      ) : (
                        <Link className={buttonClass()} to="/partner-signup">
                          List your restaurant
                        </Link>
                      )
                    }
                  />
                )}
              </section>
            </>
          );
        }}
      </Loadable>
    </div>
  );
}
