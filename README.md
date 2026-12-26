# [<img src="https://s3.internetdata.io/internetdata-public/brand/mark.svg" alt="InternetData" height="28"/>](https://internetdata.io/?utm_source=readme&utm_medium=referral&utm_campaign=graylog-plugin) InternetData for Graylog

[![release](https://img.shields.io/github/v/release/internetdata/graylog-plugin)](CHANGELOG.md)
[![license](https://img.shields.io/github/license/internetdata/graylog-plugin)](LICENSE)

The official [InternetData](https://internetdata.io/?utm_source=readme&utm_medium=referral&utm_campaign=graylog-plugin) content pack for [Graylog](https://graylog.org). It adds what is behind each `source_ip` and `destination_ip` to your messages: where the address is, whose network and company it belongs to, its abuse contact, and whether it's a VPN, a proxy, a Tor node, a privacy relay or hosting.

The location and the network go into the fields that Graylog's own Geo-Location processor writes, such as `source_geo_country_iso` and `source_as_number`, so your maps and dashboards work as they are.

![A search in Graylog for messages whose source address is a VPN, with the fields the pack added to one of them](https://raw.githubusercontent.com/internetdata/graylog-plugin/main/assets/search.png)

## Getting Started

It runs on Graylog 7.0 and later.

1. Create a free API key, with no card, in the [InternetData console](https://app.internetdata.io/?utm_source=readme&utm_medium=referral&utm_campaign=graylog-plugin).
2. Download `content_pack.json` from the [latest release](https://github.com/internetdata/graylog-plugin/releases/latest). In Graylog, open **System** > **Content Packs**, select **Upload** and choose the file.
3. Select **Install** beside **InternetData IP enrichment**, and enter the key.
4. Open **System** > **Lookup Tables** > **Data Adapters**, edit **InternetData**, turn on **Custom Error TTL** and set it to 1 hour. A content pack can't carry that setting, and without it Graylog asks again after 5 seconds about an address it got no answer for.
5. Open **System** > **Pipelines**, select **InternetData**, then **Edit connections**, and choose the streams you want enriched. Nothing is looked up before that.

Under **System** > **Configurations** > **Message Processors**, **Pipeline Processor** must come after **Message Filter Chain**, which is where Graylog puts messages into streams. Turn the **Geo-Location Processor** off if you use it, since both write the same fields.

## Fields

`source_` stands for `destination_` too. A field that isn't in your plan is left out of the message, and never `false`.

| Field | Holds | Answered on |
| --- | --- | --- |
| `source_geo_country_iso`, `source_geo_country` | The country's code and name | a free key |
| `source_geo_timezone` | The time zone, such as `Europe/Berlin` | a free key |
| `source_as_number`, `source_as_organization` | The AS number, and who runs the network | a free key |
| `source_ip_hostname` | The address's reverse DNS name | a free key |
| `source_ip_tor` | Whether it's a Tor node | a free key |
| `source_ip_relay`, `source_ip_relay_provider` | Whether it's a privacy relay, such as iCloud Private Relay, and whose | a free key |
| `source_geo_region`, `source_geo_city`, `source_geo_name` | The region and city, and the city with its country, such as `Berlin, DE` | a paid plan |
| `source_geo_coordinates` | Latitude and longitude, for the world map | a paid plan |
| `source_ip_as_type` | What the network is: `isp`, `hosting`, `business`, `education` or `government` | a paid plan |
| `source_ip_vpn`, `source_ip_vpn_provider` | Whether it's a VPN server, and whose | a paid plan |
| `source_ip_hosting` | Whether it's at a hosting or cloud provider | a paid plan |
| `source_ip_hosting_provider` | Which provider | a paid plan that includes it |
| `source_ip_residential_proxy`, `source_ip_mobile_proxy`, `source_ip_datacenter_proxy`, `source_ip_isp_proxy`, `source_ip_public_proxy` | Whether it was one of these proxies | a paid plan that includes them |
| `source_ip_company`, `source_ip_company_domain`, `source_ip_company_type` | The company behind the address | a paid plan that includes the company |
| `source_ip_abuse_email` | Where to report abuse | a paid plan that includes the abuse contact |

The [pricing page](https://internetdata.io/pricing?utm_source=readme&utm_medium=referral&utm_campaign=graylog-plugin) says which plan answers what, at the volume you need.

Search for them as for any other: `source_ip_tor:true`, or `source_as_number:39351 AND NOT source_geo_country_iso:NL`.

**To enrich another field**, such as `client_ip`, copy the rule **InternetData: source_ip** and change every `source_` in it to `client_`, its name's included. Then add the copy to the pipeline's first stage. The answers are in `client_geo_country`, `client_ip_vpn` and so on.

## Upgrading, and another key

Graylog doesn't upgrade a content pack in place, and refuses a second installation beside the first. Uninstall the one you have, on its page under **System** > **Content Packs**, then upload and install the new one, and do steps 4 and 5 again. Uninstalling removes the pipeline too, so add any rule you copied for another field to the new one's first stage.

From 1.0.0 to 1.0.1, `source_as_number` and `destination_as_number` change from a number to text, which is what Graylog's own processor writes. An index that has them as numbers keeps them so, and a chart over both kinds can fail. The next index has text alone: to start it at once, use **System** > **Indices**, your index set, **Maintenance** > **Rotate active write index**.

To change the key alone, edit the **InternetData** data adapter, where it is the value of the `X-Api-Key` header. Then delete the old key in the console, since Graylog's record of the installation goes on showing it.

## Costs and failures

Graylog keeps an address's answer for a day, on each node, for up to 100,000 addresses. Private and reserved addresses are never looked up. So a lookup is one address, once a day, for each Graylog node, however many messages name it.

A new address holds up the message that brings it until the API answers, and a known one takes no time. If the API refuses, or your quota is used up, the message goes on without the fields, and Graylog's `server.log` says why. Should the API not answer at all, that message waits as long as Graylog's `http_read_timeout` allows, which is 10 seconds unless you change it.

## What it sends

The address and your API key, to `https://api.internetdata.io`. Nothing else of the message leaves Graylog. Graylog keeps the key in the data adapter and in its record of the installation, and whoever may open either can read it.

## From a database instead

Graylog can also read InternetData's IP ASN from its own disk, with no request at all. A free key, with no card, downloads it. Graylog's Geo-Location processor takes two other vendors' files alone, but a lookup table takes this one once Graylog's check of a file's vendor is off. That is a setting its sample configuration doesn't list, tested here on Graylog 7.0 and 7.2:

1. Add this to `server.conf` on each Graylog node, or set `GRAYLOG_GEO_IP_PROCESSOR_DISABLE_IPINFO_DB_TYPE_CHECK=true` for its container, and restart it:

```
geo_ip_processor_disable_ipinfo_db_type_check = true
```

2. Put the file on each node, where Graylog may read it, and get it again each day. Turn on **Download databases** under the key's **Permissions** in the console first:

```bash
curl -fsSL -o /etc/graylog/ip_asn_v1.mmdb.tmp \
  "https://internetdata.io/api/v2/database/download?id=ip_asn_v1&format=mmdb&apikey=$INTERNETDATA_API_KEY" &&
  mv /etc/graylog/ip_asn_v1.mmdb.tmp /etc/graylog/ip_asn_v1.mmdb
```

3. Create a lookup table named `internetdata-asn`, on a data adapter of the type **Geo IP - MaxMind™ or IPinfo Databases** with that path, the database type **IPinfo ASN database**, and **Refresh file** on.
4. Use it in a pipeline rule:

```
rule "InternetData IP ASN: source_ip"
when
  has_field("source_ip")
then
  let network = lookup("internetdata-asn", to_string($message.source_ip));
  set_field("source_as_number", to_string(network.asn_numeric, ""));
  set_field("source_as_organization", network.name);
  set_field("source_ip_as_type", network.type);
end
```

## Development

`rules/` holds the rule, and `node scripts/build.mjs` writes `content_pack.json` from it. `bash scripts/e2e.sh` installs the pack in Graylog 7.2 and 7.0, in Docker, sends messages through it, and finds them again by their new fields.

## Other Libraries

There are official InternetData client libraries available for many languages including PHP, Python, Go, Java, and Ruby. See our GitHub at https://github.com/internetdata for more.

## About InternetData

Geolocation, anonymity, ownership, network, service and domain data for any IP address, AS or domain, by API or as databases you download.

[<picture><source media="(prefers-color-scheme: dark)" srcset="https://s3.internetdata.io/internetdata-public/brand/logo-dark.svg"><img src="https://s3.internetdata.io/internetdata-public/brand/logo.svg" alt="InternetData" height="40"/></picture>](https://internetdata.io/?utm_source=readme&utm_medium=referral&utm_campaign=graylog-plugin)

## License

This project is licensed under the [MIT License](LICENSE).
