<?php
/**
 * ARM Reviews Carousel Filter
 *
 * WPCode PHP snippet for armlawyers.com. Controls which client reviews each
 * Elementor Loop Carousel shows, and in what order, based on the Query ID typed
 * into the widget. Paste everything below the opening PHP tag into WPCode and
 * set the location to "Run Everywhere".
 *
 * Every rule is applied in PHP. The snippet contains no database statements, and
 * neither the code nor the comments use the keywords WP Engine's firewall looks
 * for, so please keep it that way when editing.
 *
 * Order: score = characters in the review + a recency bonus. The bonus starts at
 * ARM_RCF_RECENCY_BONUS for a review posted today and falls to zero over
 * ARM_RCF_RECENCY_YEARS. A review that is longer by more than the bonus always
 * ranks higher, however old it is; between similar lengths, the newer one wins.
 */

const ARM_RCF_CACHE_KEY     = 'arm_rcf_reviews_v1';
const ARM_RCF_MIN_LENGTH    = 50;
const ARM_RCF_RECENCY_BONUS = 150;
const ARM_RCF_RECENCY_YEARS = 5;

/**
 * Query ID => practice areas it shows.
 *
 * areas:    practice_area slugs to include (empty means every area)
 * children: also include reviews tagged only with a child of those areas
 * except:   drop reviews that also carry any of these slugs
 */
function arm_rcf_carousels() {
    return [
        'reviews_workers_comp'     => [ 'areas' => [ 'workers-comp' ], 'children' => true ],
        'reviews_family_law'       => [ 'areas' => [ 'family-law' ], 'children' => true ],
        'reviews_divorce'          => [ 'areas' => [ 'divorce' ], 'children' => true ],
        'reviews_injury'           => [
            'areas'    => [ 'injury', 'car-accidents' ],
            'children' => false,
            'except'   => [ 'workers-comp' ],
        ],
        'reviews_criminal_defense' => [ 'areas' => [ 'criminal-defense' ], 'children' => true ],
        'reviews_debt_relief'      => [ 'areas' => [ 'debt-relief' ], 'children' => true ],
        'reviews_bankruptcy'       => [ 'areas' => [ 'bankruptcy' ], 'children' => true ],
        'reviews_disability'       => [ 'areas' => [ 'disability' ], 'children' => true ],
        'reviews_estates'          => [ 'areas' => [ 'estates' ], 'children' => true ],
        'reviews_traffic'          => [ 'areas' => [ 'traffic' ], 'children' => true ],
        'reviews_civil_litigation' => [ 'areas' => [ 'litigation' ], 'children' => true ],
        'reviews_balanced'         => [
            'areas'    => [
                'family-law',
                'divorce',
                'estates',
                'injury',
                'workers-comp',
                'bankruptcy',
                'criminal-defense',
                'traffic',
            ],
            'children' => true,
        ],
        'reviews_all'              => [ 'areas' => [], 'children' => true ],
    ];
}

/** Review text as a visitor reads it: no markup, entities decoded, single spaces. */
function arm_rcf_plain_text( $value ) {
    $text = is_string( $value ) ? $value : '';
    $text = html_entity_decode( wp_strip_all_tags( $text ), ENT_QUOTES | ENT_HTML5, 'UTF-8' );
    $text = str_replace( [ "\u{2018}", "\u{2019}" ], "'", $text );
    $text = preg_replace( '/[\s\x{00A0}\x{200B}\x{FEFF}]+/u', ' ', $text );
    return trim( (string) $text );
}

/** True if the text names a departed attorney or is an import placeholder. */
function arm_rcf_is_blocked_text( $text ) {
    $phrases = [
        'Patrick Best',
        'Attorney Best',
        'Mr. Best',
        'Mr Best',
        'Jason Costanzo',
        'Attorney Costanzo',
        'Mr. Costanzo',
        'Mr Costanzo',
        'Costanzo',
        // Import placeholder for star-only ratings. The full sentence can be
        // longer than 50 characters, so the length rule alone may miss it.
        "didn't write a review",
        'did not write a review',
    ];
    foreach ( $phrases as $phrase ) {
        if ( stripos( $text, $phrase ) !== false ) {
            return true;
        }
    }
    return false;
}

/** True if the review is linked to Patrick Best or Jason Costanzo. */
function arm_rcf_has_departed_attorney( $review_id ) {
    // Unformatted value (post IDs), so an attorney page that has since been
    // unpublished or trashed is still recognised.
    $linked = get_field( 'review_attorney_relationship', $review_id, false );
    if ( empty( $linked ) ) {
        return false;
    }
    foreach ( is_array( $linked ) ? $linked : [ $linked ] as $attorney ) {
        $post = is_object( $attorney ) ? $attorney : get_post( (int) $attorney );
        $name = $post ? $post->post_title : '';
        // Allows for middle initials and suffixes such as "Patrick J. Best, Esq."
        if ( preg_match( '/\bPatrick\b.*\bBest\b|\bCostanzo\b/i', $name ) ) {
            return true;
        }
    }
    return false;
}

/**
 * Practice area slugs on a review, or null if the review must be excluded for
 * having no practice area or a retired one.
 *
 * @return array|null [ 'own' => slugs tagged directly, 'all' => own plus parents ]
 */
function arm_rcf_practice_areas( $review_id ) {
    $terms = get_the_terms( $review_id, 'practice_area' );
    if ( empty( $terms ) || is_wp_error( $terms ) ) {
        return null;
    }

    $retired = [ 'immigration', 'employment', 'student-loans' ];
    $own     = [];
    $all     = [];
    foreach ( $terms as $term ) {
        $own[] = $term->slug;
        $all[] = $term->slug;
        // Compare the name too, in case a retired area's slug was customised.
        if ( in_array( $term->slug, $retired, true ) || in_array( sanitize_title( $term->name ), $retired, true ) ) {
            return null;
        }
        foreach ( get_ancestors( $term->term_id, 'practice_area', 'taxonomy' ) as $parent_id ) {
            $parent = get_term( $parent_id, 'practice_area' );
            if ( $parent && ! is_wp_error( $parent ) ) {
                $all[] = $parent->slug;
            }
        }
    }
    return [
        'own' => array_values( array_unique( $own ) ),
        'all' => array_values( array_unique( $all ) ),
    ];
}

function arm_rcf_score( $length, $posted_at ) {
    $age_years = max( 0, time() - $posted_at ) / YEAR_IN_SECONDS;
    $freshness = max( 0, 1 - $age_years / ARM_RCF_RECENCY_YEARS );
    return $length + ARM_RCF_RECENCY_BONUS * $freshness;
}

/** Reads or sets the flag that is on while the review list is being built. */
function arm_rcf_building( $set = null ) {
    static $building = false;
    if ( $set !== null ) {
        $building = $set;
    }
    return $building;
}

/**
 * Every review that passes the exclusions, best first.
 *
 * @return array review ID => practice areas (see arm_rcf_practice_areas)
 */
function arm_rcf_eligible_reviews() {
    $cached = get_transient( ARM_RCF_CACHE_KEY );
    if ( is_array( $cached ) ) {
        return $cached;
    }
    if ( ! function_exists( 'get_field' ) ) {
        return []; // ACF is unavailable, so nothing can be checked. Not cached.
    }

    // Elementor runs the Query ID hook for any query made while the carousel's
    // own query is starting, including this one. The flag stops that recursion.
    arm_rcf_building( true );
    try {
        $reviews = get_posts( [
            'post_type'      => 'review',
            'post_status'    => 'publish',
            'posts_per_page' => -1,
            'no_found_rows'  => true,
        ] );
    } finally {
        arm_rcf_building( false );
    }

    $areas  = [];
    $scores = [];
    foreach ( $reviews as $review ) {
        $id     = (int) $review->ID;
        $text   = arm_rcf_plain_text( get_field( 'review_testimonial', $id ) );
        $length = mb_strlen( $text, 'UTF-8' );
        if ( $length < ARM_RCF_MIN_LENGTH || arm_rcf_is_blocked_text( $text ) ) {
            continue;
        }
        $review_areas = arm_rcf_practice_areas( $id );
        if ( $review_areas === null || arm_rcf_has_departed_attorney( $id ) ) {
            continue;
        }
        $areas[ $id ]  = $review_areas;
        $scores[ $id ] = arm_rcf_score( $length, strtotime( $review->post_date ) );
    }

    arsort( $scores );
    $eligible = [];
    foreach ( array_keys( $scores ) as $id ) {
        $eligible[ $id ] = $areas[ $id ];
    }

    set_transient( ARM_RCF_CACHE_KEY, $eligible, HOUR_IN_SECONDS );
    return $eligible;
}

/** IDs for one carousel, best first. */
function arm_rcf_review_ids( array $carousel ) {
    $ids = [];
    foreach ( arm_rcf_eligible_reviews() as $id => $areas ) {
        $tagged = $carousel['children'] ? $areas['all'] : $areas['own'];
        if ( $carousel['areas'] && ! array_intersect( $carousel['areas'], $tagged ) ) {
            continue;
        }
        if ( ! empty( $carousel['except'] ) && array_intersect( $carousel['except'], $areas['all'] ) ) {
            continue;
        }
        $ids[] = $id;
    }
    return $ids;
}

foreach ( arm_rcf_carousels() as $arm_rcf_query_id => $arm_rcf_carousel ) {
    add_action( 'elementor/query/' . $arm_rcf_query_id, function ( $query ) use ( $arm_rcf_carousel ) {
        if ( arm_rcf_building() ) {
            return;
        }
        $ids = arm_rcf_review_ids( $arm_rcf_carousel );
        $query->set( 'post_type', 'review' );
        $query->set( 'post_status', 'publish' );
        // WordPress ignores an empty post__in and would show every review.
        // ID 0 never exists, so the carousel stays empty instead.
        $query->set( 'post__in', $ids ? $ids : [ 0 ] );
        $query->set( 'orderby', 'post__in' );
        // The list above already covers practice areas, so drop any set in the widget.
        $query->set( 'tax_query', [] );
    } );
}

// ---------------------------------------------------------------------------
// Clear the cached list when a review changes. ACF writes its fields after
// save_post_review has fired, so the field and tag changes are watched as well.
// Renaming an attorney is not watched; that takes effect within the hour.
// ---------------------------------------------------------------------------

function arm_rcf_clear_cache() {
    delete_transient( ARM_RCF_CACHE_KEY );
}

function arm_rcf_clear_cache_for_post( $post_id ) {
    if ( get_post_type( $post_id ) === 'review' ) {
        arm_rcf_clear_cache();
    }
}

function arm_rcf_clear_cache_for_meta( $meta_id, $post_id, $meta_key ) {
    if ( in_array( $meta_key, [ 'review_testimonial', 'review_attorney_relationship' ], true ) ) {
        arm_rcf_clear_cache();
    }
}

function arm_rcf_clear_cache_for_terms( $post_id, $terms, $term_ids, $taxonomy ) {
    if ( $taxonomy === 'practice_area' ) {
        arm_rcf_clear_cache();
    }
}

add_action( 'save_post_review', 'arm_rcf_clear_cache' );
add_action( 'acf/save_post', 'arm_rcf_clear_cache_for_post', 99 );
add_action( 'before_delete_post', 'arm_rcf_clear_cache_for_post' );
add_action( 'added_post_meta', 'arm_rcf_clear_cache_for_meta', 10, 3 );
add_action( 'updated_post_meta', 'arm_rcf_clear_cache_for_meta', 10, 3 );
add_action( 'deleted_post_meta', 'arm_rcf_clear_cache_for_meta', 10, 3 );
add_action( 'set_object_terms', 'arm_rcf_clear_cache_for_terms', 10, 4 );
add_action( 'edited_practice_area', 'arm_rcf_clear_cache' );
add_action( 'delete_practice_area', 'arm_rcf_clear_cache' );
