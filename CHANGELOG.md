# Changelog

What each release changed for you, newest first. Each line is a commit's summary, linked to its full description and diff.

## 1.0.1 - 2026-12-26

To upgrade, uninstall 1.0.0 first, as the README says: Graylog has no upgrade in place.

### Fixes

- Write `source_as_number` and `destination_as_number` as text, as Graylog's own Geo-Location processor does. An index that already has them as numbers keeps them so, and the next one has text ([`e5e8ea9`](https://github.com/internetdata/graylog-plugin/commit/e5e8ea9b649175b05bcac55c51b3e14d9739c3d0))
- Never look up `fec0::/10`, `64:ff9b:1::/48`, `3fff::/20` or any other IPv6 address that nobody has been given, and do look up the IPv4 address 32.1.13.184 ([`e5e8ea9`](https://github.com/internetdata/graylog-plugin/commit/e5e8ea9b649175b05bcac55c51b3e14d9739c3d0))
- Say in the README that Graylog's record of an installation shows your API key too, and how to enrich a field of another name ([`e5e8ea9`](https://github.com/internetdata/graylog-plugin/commit/e5e8ea9b649175b05bcac55c51b3e14d9739c3d0))

## 1.0.0 - 2026-12-23

### Features

- Enrich messages in Graylog from InternetData's databases ([`470ef3f`](https://github.com/internetdata/graylog-plugin/commit/470ef3fde339aca25001e9f001332f871d3197b1))
