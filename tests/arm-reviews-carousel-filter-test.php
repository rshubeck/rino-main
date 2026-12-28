<?php
/**
 * Tests for snippets/arm-reviews-carousel-filter.php with WordPress stubbed out.
 * Run: php tests/arm-reviews-carousel-filter-test.php
 */

error_reporting( E_ALL );
set_error_handler( function ( $no, $msg, $file, $line ) {
    throw new ErrorException( $msg, 0, $no, $file, $line );
} );

const HOUR_IN_SECONDS = 3600;
const DAY_IN_SECONDS  = 86400;
const YEAR_IN_SECONDS = 31536000;

class WP_Query {
    public $vars = [];
    public function set( $key, $value ) {
        $this->vars[ $key ] = $value;
    }
}

// Stub WordPress. $wp holds the fake site.
$wp    = [];
$hooks = [];

function add_action( $hook, $fn, $priority = 10, $args = 1 ) {
    $GLOBALS['hooks'][ $hook ][] = [ $fn, $args ];
}
function do_action( $hook, ...$args ) {
    foreach ( $GLOBALS['hooks'][ $hook ] ?? [] as [ $fn, $count ] ) {
        $fn( ...array_slice( $args, 0, $count ) );
    }
}
function get_transient( $key ) {
    return $GLOBALS['wp']['transients'][ $key ] ?? false;
}
function set_transient( $key, $value, $ttl ) {
    $GLOBALS['wp']['transients'][ $key ] = $value;
}
function delete_transient( $key ) {
    unset( $GLOBALS['wp']['transients'][ $key ] );
}
function get_posts( $args ) {
    global $wp;
    if ( ++$wp['get_posts_calls'] > 5 ) {
        throw new RuntimeException( 'Recursion: get_posts called repeatedly' );
    }
    // Elementor Pro keeps its pre_get_posts callback attached while the carousel
    // query runs, so a nested query fires the same Query ID hook and is subject
    // to whatever that hook sets.
    $query = new WP_Query();
    if ( $wp['active_query_id'] ) {
        do_action( 'elementor/query/' . $wp['active_query_id'], $query );
    }
    $only = $query->vars['post__in'] ?? null;
    return array_values( array_filter(
        $wp['posts'],
        fn( $p ) => $p->post_type === $args['post_type'] && ( ! $only || in_array( $p->ID, $only, true ) )
    ) );
}
function get_post( $id ) {
    return $GLOBALS['wp']['posts'][ $id ] ?? null;
}
function get_post_type( $id ) {
    return get_post( $id )->post_type ?? false;
}
function get_field( $name, $id, $format = true ) {
    return $GLOBALS['wp']['posts'][ $id ]->fields[ $name ] ?? null;
}
function get_the_terms( $id, $taxonomy ) {
    $slugs = $GLOBALS['wp']['posts'][ $id ]->areas;
    return $slugs ? array_map( 'term_by_slug', $slugs ) : false;
}
function get_ancestors( $id, $type, $resource ) {
    $parent = get_term( $id, $type )->parent;
    return $parent ? array_merge( [ $parent ], get_ancestors( $parent, $type, $resource ) ) : [];
}
function get_term( $id, $taxonomy ) {
    return $GLOBALS['wp']['terms'][ $id ];
}
function is_wp_error( $thing ) {
    return false;
}
function sanitize_title( $title ) {
    return trim( preg_replace( '/[^a-z0-9]+/', '-', strtolower( $title ) ), '-' );
}
function wp_strip_all_tags( $text ) {
    return trim( strip_tags( $text ) );
}

// Fake-site helpers.
function term_by_slug( $slug ) {
    foreach ( $GLOBALS['wp']['terms'] as $term ) {
        if ( $term->slug === $slug ) {
            return $term;
        }
    }
    throw new InvalidArgumentException( "No term $slug" );
}
function add_term( $slug, $parent = 0, $name = null ) {
    $id = count( $GLOBALS['wp']['terms'] ) + 1;
    $GLOBALS['wp']['terms'][ $id ] = (object) [
        'term_id' => $id,
        'slug'    => $slug,
        'name'    => $name ?? ucwords( str_replace( '-', ' ', $slug ) ),
        'parent'  => $parent,
    ];
    return $id;
}
function add_post( $type, $title, $fields = [], $areas = [], $age_days = 30 ) {
    $id = count( $GLOBALS['wp']['posts'] ) + 101;
    $GLOBALS['wp']['posts'][ $id ] = (object) [
        'ID'         => $id,
        'post_type'  => $type,
        'post_title' => $title,
        'post_date'  => gmdate( 'Y-m-d H:i:s', time() - $age_days * DAY_IN_SECONDS ),
        'fields'     => $fields,
        'areas'      => $areas,
    ];
    return $id;
}
/** Adds a review. $text may be a length in characters. */
function review( $text, $areas = [ 'divorce' ], $age_days = 30, $attorneys = null ) {
    $text = is_int( $text ) ? str_repeat( 'x', $text ) : $text;
    return add_post( 'review', 'Client', [
        'review_testimonial'           => $text,
        'review_attorney_relationship' => $attorneys,
    ], $areas, $age_days );
}
function reset_site() {
    $GLOBALS['wp'] = [
        'transients'      => [],
        'posts'           => [],
        'terms'           => [],
        'get_posts_calls' => 0,
        'active_query_id' => '',
    ];
    $tree = [
        'civil-rights-constitutional-law' => [],
        'criminal-defense' => [ 'drug-charges', 'dui-defense' ],
        'debt-relief'      => [ 'bankruptcy', 'foreclosure', 'student-loans', 'taxes' ],
        'disability'       => [ 'ltd', 'ssdi', 'ssi' ],
        'employment'       => [],
        'estates'          => [ 'probate', 'trusts', 'wills' ],
        'family-law'       => [ 'adoption', 'child-custody', 'child-support', 'divorce' ],
        'immigration'      => [],
        'injury'           => [ 'car-accidents', 'workers-comp' ],
        'litigation'       => [],
        'traffic'          => [ 'reckless-driving', 'speeding-tickets' ],
    ];
    foreach ( $tree as $parent => $children ) {
        $parent_id = add_term( $parent );
        foreach ( $children as $child ) {
            add_term( $child, $parent_id );
        }
    }
}
/** Loads a carousel the way Elementor does and returns the query variables. */
function carousel( $query_id ) {
    if ( empty( $GLOBALS['hooks'][ "elementor/query/$query_id" ] ) ) {
        throw new RuntimeException( "No hook for $query_id" );
    }
    $GLOBALS['wp']['active_query_id'] = $query_id;
    $GLOBALS['wp']['get_posts_calls'] = 0;
    $query = new WP_Query();
    do_action( "elementor/query/$query_id", $query );
    $GLOBALS['wp']['active_query_id'] = '';
    return $query->vars;
}
function shown( $query_id ) {
    return carousel( $query_id )['post__in'];
}
function same( $expected, $actual, $what = '' ) {
    if ( $expected !== $actual ) {
        throw new RuntimeException( trim( "$what expected " . json_encode( $expected ) . ' got ' . json_encode( $actual ) ) );
    }
}

$snippet = $argv[1] ?? __DIR__ . '/../snippets/arm-reviews-carousel-filter.php';
require $snippet;

$tests = [];

$tests['drops empty reviews and reviews under 50 characters'] = function () {
    review( '' );
    review( null );
    review( 49 );
    $kept = review( 50 );
    same( [ $kept ], shown( 'reviews_all' ) );
};

$tests['counts visible characters, not padding, markup or bytes'] = function () {
    review( 'Great!' . str_repeat( ' ', 60 ) );
    review( '<p class="a-long-class-name-that-is-not-review-text">Great!</p>' );
    review( 'Great!' . str_repeat( '&nbsp;', 20 ) );
    review( str_repeat( "\u{00E9}", 30 ) ); // 30 characters, 60 bytes
    same( [ 0 ], shown( 'reviews_all' ) );
};

$tests['drops the star-only placeholder even when it is over 50 characters'] = function () {
    review( "The user didn't write a review, and has left just a rating." );
    review( "The user didn\u{2019}t write a review, and has left just a rating." );
    review( 'The user didn&#8217;t write a review, and has left just a rating.' );
    same( [ 0 ], shown( 'reviews_all' ) );
};

$tests['drops reviews with no practice area'] = function () {
    review( 200, [] );
    $kept = review( 200, [ 'litigation' ] );
    same( [ $kept ], shown( 'reviews_all' ) );
};

$tests['drops reviews that mention departed attorneys'] = function () {
    $pad = str_repeat( ' very helpful', 10 );
    foreach ( [ 'Patrick Best', 'Attorney Best', 'Mr. Best', 'Mr Best', 'mr.  best', 'Mr.&nbsp;Best', 'Jason Costanzo', 'Attorney Costanzo', 'Mr. Costanzo', 'Mr Costanzo', 'COSTANZO' ] as $name ) {
        review( "$name was$pad" );
    }
    $kept = review( "Simply the best lawyers in town,$pad" );
    same( [ $kept ], shown( 'reviews_all' ) );
};

$tests['drops reviews linked to departed attorneys'] = function () {
    $best     = add_post( 'attorney', 'Patrick J. Best, Esq.' );
    $costanzo = add_post( 'attorney', 'Jason Costanzo' );
    $current  = add_post( 'attorney', 'Pat Bestwick' );
    review( 200, [ 'divorce' ], 30, [ (string) $current, (string) $best ] );
    review( 200, [ 'divorce' ], 30, [ $costanzo ] );
    review( 200, [ 'divorce' ], 30, $best );
    review( 200, [ 'divorce' ], 30, get_post( $best ) );
    $kept = review( 200, [ 'divorce' ], 30, [ $current, 99999 ] );
    same( [ $kept ], shown( 'reviews_all' ) );
};

$tests['drops reviews with a retired practice area, even alongside a current one'] = function () {
    add_term( 'employment-law-old', 0, 'Employment' );
    review( 200, [ 'immigration' ] );
    review( 200, [ 'employment', 'divorce' ] );
    review( 200, [ 'student-loans', 'bankruptcy' ] );
    review( 200, [ 'employment-law-old' ] );
    $kept = review( 200, [ 'bankruptcy' ] );
    same( [ $kept ], shown( 'reviews_all' ) );
};

$tests['each practice-area carousel includes its own area and children only'] = function () {
    $ids = [];
    foreach ( $GLOBALS['wp']['terms'] as $term ) {
        $ids[ $term->slug ] = review( 200, [ $term->slug ] );
    }
    $expected = [
        'reviews_workers_comp'     => [ 'workers-comp' ],
        'reviews_family_law'       => [ 'family-law', 'adoption', 'child-custody', 'child-support', 'divorce' ],
        'reviews_divorce'          => [ 'divorce' ],
        'reviews_injury'           => [ 'injury', 'car-accidents' ],
        'reviews_criminal_defense' => [ 'criminal-defense', 'drug-charges', 'dui-defense' ],
        'reviews_debt_relief'      => [ 'debt-relief', 'bankruptcy', 'foreclosure', 'taxes' ],
        'reviews_bankruptcy'       => [ 'bankruptcy' ],
        'reviews_disability'       => [ 'disability', 'ltd', 'ssdi', 'ssi' ],
        'reviews_estates'          => [ 'estates', 'probate', 'trusts', 'wills' ],
        'reviews_traffic'          => [ 'traffic', 'reckless-driving', 'speeding-tickets' ],
        'reviews_civil_litigation' => [ 'litigation' ],
        'reviews_balanced'         => [
            'family-law', 'adoption', 'child-custody', 'child-support', 'divorce',
            'estates', 'probate', 'trusts', 'wills',
            'injury', 'car-accidents', 'workers-comp',
            'bankruptcy',
            'criminal-defense', 'drug-charges', 'dui-defense',
            'traffic', 'reckless-driving', 'speeding-tickets',
        ],
        'reviews_all'              => array_diff( array_keys( $ids ), [ 'immigration', 'employment', 'student-loans' ] ),
    ];
    foreach ( $expected as $query_id => $slugs ) {
        $want = array_values( array_intersect_key( $ids, array_flip( $slugs ) ) );
        $got  = shown( $query_id );
        sort( $want );
        sort( $got );
        same( $want, $got, $query_id );
    }
};

$tests['injury carousel drops reviews also tagged workers-comp'] = function () {
    review( 200, [ 'injury', 'workers-comp' ] );
    review( 200, [ 'car-accidents', 'workers-comp' ] );
    $kept = review( 200, [ 'injury', 'car-accidents' ] );
    same( [ $kept ], shown( 'reviews_injury' ) );
};

$tests['sorts by length plus recency'] = function () {
    $short_new = review( 60, [ 'divorce' ], 1 );
    $long_old  = review( 500, [ 'divorce' ], 365 * 14 );
    $long_new  = review( 500, [ 'divorce' ], 1 );
    $short_old = review( 60, [ 'divorce' ], 365 * 14 );
    same( [ $long_new, $long_old, $short_new, $short_old ], shown( 'reviews_divorce' ) );
    same( 'post__in', carousel( 'reviews_divorce' )['orderby'] );
};

$tests['shows nothing, not everything, when no review qualifies'] = function () {
    same( [ 0 ], shown( 'reviews_all' ), 'no reviews' );
    review( 200, [ 'divorce' ] );
    delete_transient( ARM_RCF_CACHE_KEY );
    same( [ 0 ], shown( 'reviews_traffic' ), 'no match' );
};

$tests['shares one cached list between carousels'] = function () {
    review( 200 );
    shown( 'reviews_all' );
    shown( 'reviews_divorce' );
    same( 0, $GLOBALS['wp']['get_posts_calls'] );
};

$tests['clears the cache when a review changes'] = function () {
    $id     = review( 200 );
    $page   = add_post( 'page', 'Home' );
    $clears = function ( $expected, $hook, ...$args ) {
        shown( 'reviews_all' );
        do_action( $hook, ...$args );
        same( $expected, get_transient( ARM_RCF_CACHE_KEY ) === false, "$hook " . json_encode( $args ) );
    };
    $clears( true, 'save_post_review', $id );
    $clears( true, 'acf/save_post', $id );
    $clears( false, 'acf/save_post', $page );
    $clears( false, 'acf/save_post', 'options' );
    $clears( true, 'before_delete_post', $id );
    foreach ( [ 'added_post_meta', 'updated_post_meta', 'deleted_post_meta' ] as $hook ) {
        $clears( true, $hook, 1, $id, 'review_testimonial', 'text' );
        $clears( true, $hook, 1, $id, 'review_attorney_relationship', [] );
        $clears( false, $hook, 1, $id, '_edit_lock', '' );
    }
    $clears( true, 'set_object_terms', $id, [], [], 'practice_area' );
    $clears( false, 'set_object_terms', $id, [], [], 'category' );
    $clears( true, 'edited_practice_area', 1 );
    $clears( true, 'delete_practice_area', 1 );

    // An edit shows up on the next load.
    $GLOBALS['wp']['posts'][ $id ]->fields['review_testimonial'] = 'Too short now';
    do_action( 'updated_post_meta', 1, $id, 'review_testimonial', 'Too short now' );
    same( [ 0 ], shown( 'reviews_all' ) );
};

$tests['contains none of the words the firewall blocks'] = function () use ( $snippet ) {
    preg_match_all( '/\b(select|union|join|not\s+in|order\s+by|from\s+wp_|wpdb)\b/i', file_get_contents( $snippet ), $found );
    same( [], $found[0] );
};

$failed = 0;
foreach ( $tests as $name => $test ) {
    reset_site();
    try {
        $test();
        echo "ok    $name\n";
    } catch ( Throwable $e ) {
        $failed++;
        echo "FAIL  $name: {$e->getMessage()}\n";
    }
}
echo count( $tests ) - $failed . ' of ' . count( $tests ) . " passed\n";
exit( $failed ? 1 : 0 );
